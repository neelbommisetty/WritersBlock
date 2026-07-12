import {
  existsSync,
  mkdirSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  hashContent,
  ProjectSchema,
  TimestampSchema,
  type Artifact,
  type ArtifactVersion,
  type Project,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  openWritingProjectStore,
  type CreateArtifactCommand,
  type WritingProjectStore,
} from '../src/index.js';
import {
  createProjectStoreRuntime,
  nodeProjectStoreDependencies,
  type ArtifactWritePhase,
  type ProjectFileSystem,
} from '../src/testing.js';

const phases: readonly ArtifactWritePhase[] = [
  'staged',
  'intent-committed',
  'markdown-promoted',
  'intent-promoted',
  'finalized',
];
const directories: string[] = [];

function createProject(): Project {
  const createdAt = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Recovery novel',
    description: null,
    createdAt,
    updatedAt: createdAt,
  });
}

function createCommand(project: Project, content = 'Opening'): CreateArtifactCommand {
  const artifactId = createArtifactId();
  const versionId = createArtifactVersionId();
  const createdAt = TimestampSchema.parse('2026-07-11T12:01:00.000Z');
  const initialVersion = ArtifactVersionSchema.parse({
    schemaVersion: 1,
    kind: 'artifact-version',
    id: versionId,
    projectId: project.id,
    artifactId,
    ordinal: 1,
    parentVersionId: null,
    content,
    contentHash: hashContent(content),
    origin: { type: 'writer-edit' },
    createdAt,
  });
  const artifact = ArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'artifact',
    id: artifactId,
    projectId: project.id,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    title: 'Chapter one',
    relativePath: 'chapters/one.md',
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: versionId,
    createdAt,
    updatedAt: createdAt,
  });
  return { artifact, initialVersion };
}

function nextRecords(
  artifact: Artifact,
  base: ArtifactVersion,
): { artifact: Artifact; version: ArtifactVersion } {
  const createdAt = TimestampSchema.parse('2026-07-11T12:02:00.000Z');
  const content = 'Revised opening';
  const version = ArtifactVersionSchema.parse({
    ...base,
    id: createArtifactVersionId(),
    ordinal: 2,
    parentVersionId: base.id,
    content,
    contentHash: hashContent(content),
    createdAt,
  });
  return {
    artifact: ArtifactSchema.parse({
      ...artifact,
      currentVersionId: version.id,
      updatedAt: createdAt,
    }),
    version,
  };
}

function setupFaultRuntime(): {
  readonly directory: string;
  readonly project: Project;
  readonly store: WritingProjectStore;
  crashAt(phase: ArtifactWritePhase): void;
} {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-recovery-'));
  directories.push(directory);
  const project = createProject();
  let crashPhase: ArtifactWritePhase | undefined;
  const runtime = createProjectStoreRuntime({
    ...nodeProjectStoreDependencies,
    completedWritePhase(phase) {
      if (phase === crashPhase) {
        crashPhase = undefined;
        throw new Error('injected crash');
      }
    },
  });
  return {
    directory,
    project,
    store: runtime.create({ projectDirectory: directory, project }),
    crashAt(phase) {
      crashPhase = phase;
    },
  };
}

function expectCleanRecoveryState(directory: string): void {
  expect(readdirSync(join(directory, '.writersblock/staging'))).toEqual([]);
  const db = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
    readOnly: true,
  });
  expect(db.prepare('SELECT count(*) AS count FROM write_intents').get()?.count).toBe(0);
  db.close();
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('write-phase recovery', () => {
  it.each(phases)('reopens create faults after %s to one complete state', async (phase) => {
    const context = setupFaultRuntime();
    const command = createCommand(context.project);
    context.crashAt(phase);
    await expect(context.store.createArtifact(command)).rejects.toBeDefined();
    context.store.close();

    const recovered = openWritingProjectStore({ projectDirectory: context.directory });
    const shouldComplete = phase !== 'staged';
    expect(recovered.artifacts.list()).toHaveLength(shouldComplete ? 1 : 0);
    expect(recovered.storeRevision).toBe(shouldComplete ? 1 : 0);
    expect(existsSync(join(context.directory, command.artifact.relativePath))).toBe(shouldComplete);
    if (shouldComplete) {
      expect(readFileSync(join(context.directory, command.artifact.relativePath), 'utf8')).toBe(
        command.initialVersion.content,
      );
    }
    expectCleanRecoveryState(context.directory);
    recovered.close();

    const repeated = openWritingProjectStore({ projectDirectory: context.directory });
    expect(repeated.artifacts.list()).toHaveLength(shouldComplete ? 1 : 0);
    expect(repeated.storeRevision).toBe(shouldComplete ? 1 : 0);
    repeated.close();
  });

  it.each(phases)('reopens edit faults after %s to one complete state', async (phase) => {
    const context = setupFaultRuntime();
    const initial = createCommand(context.project);
    await context.store.createArtifact(initial);
    const next = nextRecords(initial.artifact, initial.initialVersion);
    context.crashAt(phase);
    await expect(context.store.commitArtifactVersion(next)).rejects.toBeDefined();
    context.store.close();

    const recovered = openWritingProjectStore({ projectDirectory: context.directory });
    const shouldComplete = phase !== 'staged';
    const expectedContent = shouldComplete ? next.version.content : initial.initialVersion.content;
    expect(readFileSync(join(context.directory, initial.artifact.relativePath), 'utf8')).toBe(
      expectedContent,
    );
    expect(recovered.artifacts.listVersions(initial.artifact.id)).toHaveLength(
      shouldComplete ? 2 : 1,
    );
    expect(recovered.storeRevision).toBe(shouldComplete ? 2 : 1);
    expectCleanRecoveryState(context.directory);
    recovered.close();
  });

  it('rolls back a staged intent when its owned stage is missing and prior state is complete', async () => {
    const context = setupFaultRuntime();
    const command = createCommand(context.project);
    context.crashAt('intent-committed');
    await expect(context.store.createArtifact(command)).rejects.toBeDefined();
    context.store.close();
    unlinkSync(
      join(context.directory, '.writersblock/staging', `${command.initialVersion.id}.tmp`),
    );

    const recovered = openWritingProjectStore({ projectDirectory: context.directory });
    expect(recovered.artifacts.list()).toEqual([]);
    expectCleanRecoveryState(context.directory);
    recovered.close();
  });

  it('preserves contradictory evidence and fails closed without guessing', async () => {
    const context = setupFaultRuntime();
    const command = createCommand(context.project);
    context.crashAt('intent-committed');
    await expect(context.store.createArtifact(command)).rejects.toBeDefined();
    context.store.close();
    const target = join(context.directory, command.artifact.relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, 'External content', { encoding: 'utf8', flag: 'wx' });

    expect(() => openWritingProjectStore({ projectDirectory: context.directory })).toThrowError(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    expect(readFileSync(target, 'utf8')).toBe('External content');
    expect(
      existsSync(
        join(context.directory, '.writersblock/staging', `${command.initialVersion.id}.tmp`),
      ),
    ).toBe(true);
  });

  it.each(['stage', 'target'] as const)('rejects and preserves a %s symlink', async (kind) => {
    const context = setupFaultRuntime();
    const command = createCommand(context.project);
    context.crashAt('intent-committed');
    await expect(context.store.createArtifact(command)).rejects.toBeDefined();
    context.store.close();

    const stage = join(
      context.directory,
      '.writersblock/staging',
      `${command.initialVersion.id}.tmp`,
    );
    const target = join(context.directory, command.artifact.relativePath);
    const externalDirectory = mkdtempSync(join(tmpdir(), 'writersblock-external-'));
    directories.push(externalDirectory);
    const external = join(externalDirectory, `external-${kind}.md`);
    writeFileSync(external, command.initialVersion.content);
    if (kind === 'stage') {
      unlinkSync(stage);
      symlinkSync(external, stage);
    } else {
      mkdirSync(dirname(target), { recursive: true });
      symlinkSync(external, target);
    }

    expect(() => openWritingProjectStore({ projectDirectory: context.directory })).toThrowError(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    expect(lstatSync(kind === 'stage' ? stage : target).isSymbolicLink()).toBe(true);
  });

  it.each(['prior', 'next'] as const)(
    'preserves mismatched staged content beside the %s complete target',
    async (state) => {
      const context = setupFaultRuntime();
      const command = createCommand(context.project);
      context.crashAt(state === 'prior' ? 'intent-committed' : 'markdown-promoted');
      await expect(context.store.createArtifact(command)).rejects.toBeDefined();
      context.store.close();
      const stage = join(
        context.directory,
        '.writersblock/staging',
        `${command.initialVersion.id}.tmp`,
      );
      writeFileSync(stage, 'Mismatched stage');

      expect(() => openWritingProjectStore({ projectDirectory: context.directory })).toThrowError(
        expect.objectContaining({ code: 'store-recovery-required' }),
      );
      expect(readFileSync(stage, 'utf8')).toBe('Mismatched stage');
    },
  );

  it('syncs inferred rename directories before advancing intent state', async () => {
    const context = setupFaultRuntime();
    const command = createCommand(context.project);
    context.crashAt('markdown-promoted');
    await expect(context.store.createArtifact(command)).rejects.toBeDefined();
    context.store.close();

    const calls: string[] = [];
    const base = nodeProjectStoreDependencies.fileSystem;
    const fileSystem: ProjectFileSystem = {
      ...base,
      syncDirectory(path) {
        calls.push(path);
        base.syncDirectory(path);
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, fileSystem });
    const recovered = runtime.open({ projectDirectory: context.directory });
    expect(calls.slice(0, 2)).toEqual([
      dirname(join(context.directory, command.artifact.relativePath)),
      join(context.directory, '.writersblock/staging'),
    ]);
    recovered.close();
  });
});
