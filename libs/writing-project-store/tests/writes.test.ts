import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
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
  createWritingProjectStore,
  openWritingProjectStore,
  type CreateArtifactCommand,
  type WritingProjectStore,
} from '../src/index.js';
import {
  createProjectStoreRuntime,
  nodeProjectDatabaseFactory,
  nodeProjectStoreDependencies,
  type ProjectDatabaseFactory,
  type ProjectFileSystem,
} from '../src/testing.js';

const directories: string[] = [];

function timestamp(value: string) {
  return TimestampSchema.parse(value);
}

function createProject(): Project {
  const createdAt = timestamp('2026-07-11T12:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Write coordinator novel',
    description: null,
    createdAt,
    updatedAt: createdAt,
  });
}

function createArtifactCommand(
  project: Project,
  relativePath: string,
  content: string,
  createdAt = timestamp('2026-07-11T12:01:00.000Z'),
): CreateArtifactCommand {
  const artifactId = createArtifactId();
  const versionId = createArtifactVersionId();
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
    title: relativePath,
    relativePath,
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
  content: string,
  createdAt: string,
): { artifact: Artifact; version: ArtifactVersion } {
  const version = ArtifactVersionSchema.parse({
    ...base,
    id: createArtifactVersionId(),
    ordinal: base.ordinal + 1,
    parentVersionId: base.id,
    content,
    contentHash: hashContent(content),
    createdAt: timestamp(createdAt),
  });
  return {
    artifact: ArtifactSchema.parse({
      ...artifact,
      currentVersionId: version.id,
      updatedAt: version.createdAt,
    }),
    version,
  };
}

function setup(): { directory: string; project: Project; store: WritingProjectStore } {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-writes-'));
  directories.push(directory);
  const project = createProject();
  return {
    directory,
    project,
    store: createWritingProjectStore({ projectDirectory: directory, project }),
  };
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('serialized artifact writes', () => {
  it('creates and commits portable Markdown with immutable version history', async () => {
    const { directory, store } = setup();
    const command = createArtifactCommand(store.manifest.project, 'chapters/one.md', 'Opening');
    await store.createArtifact(command);
    expect(store.storeRevision).toBe(1);
    expect(store.artifactFiles.get(command.artifact.id)).toEqual({
      artifactId: command.artifact.id,
      status: 'present',
      changedAt: command.initialVersion.createdAt,
    });

    const next = nextRecords(
      command.artifact,
      command.initialVersion,
      'Revised opening',
      '2026-07-11T12:02:00.000Z',
    );
    await store.commitArtifactVersion(next);
    expect(store.storeRevision).toBe(2);

    expect(readFileSync(join(directory, 'chapters/one.md'), 'utf8')).toBe('Revised opening');
    expect(store.artifacts.get(command.artifact.id)).toEqual(next.artifact);
    expect(store.artifacts.listVersions(command.artifact.id)).toEqual([
      command.initialVersion,
      next.version,
    ]);
    expect(store.artifactFiles.list()).toEqual([
      {
        artifactId: command.artifact.id,
        status: 'present',
        changedAt: command.initialVersion.createdAt,
      },
    ]);

    store.close();
    const db = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(db.prepare('SELECT count(*) AS count FROM write_intents').get()?.count).toBe(0);
    expect(
      db
        .prepare(
          "SELECT count(*) AS count FROM artifact_search WHERE artifact_search MATCH 'Revised'",
        )
        .get()?.count,
    ).toBe(1);
    db.close();
    expect(readdirSync(join(directory, '.writersblock/staging'))).toEqual([]);

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.artifacts.listVersions(command.artifact.id)).toEqual([
      command.initialVersion,
      next.version,
    ]);
    expect(reopened.storeRevision).toBe(2);
    expect(reopened.artifactFiles.get(command.artifact.id)).toEqual({
      artifactId: command.artifact.id,
      status: 'present',
      changedAt: command.initialVersion.createdAt,
    });
    expect(readFileSync(join(directory, 'chapters/one.md'), 'utf8')).toBe(next.version.content);
    reopened.close();
  });

  it('serializes concurrent creates in call order', async () => {
    const { store } = setup();
    const first = createArtifactCommand(store.manifest.project, 'chapters/one.md', 'One');
    const second = createArtifactCommand(store.manifest.project, 'chapters/two.md', 'Two');
    const completions: string[] = [];

    await Promise.all([
      store.createArtifact(first).then(() => completions.push('first')),
      store.createArtifact(second).then(() => completions.push('second')),
    ]);

    expect(completions).toEqual(['first', 'second']);
    expect(store.artifacts.list()).toHaveLength(2);
    store.close();
  });

  it('rejects incomplete or pre-creation artifact file state on reopen', async () => {
    const missingState = setup();
    const missingCommand = createArtifactCommand(
      missingState.project,
      'chapters/missing-state.md',
      'Opening',
    );
    await missingState.store.createArtifact(missingCommand);
    missingState.store.close();
    const missingDb = new DatabaseSync(
      join(missingState.directory, '.writersblock/project.sqlite3'),
    );
    missingDb
      .prepare('DELETE FROM artifact_file_states WHERE artifact_id = ?')
      .run(missingCommand.artifact.id);
    missingDb.close();
    expect(() => openWritingProjectStore({ projectDirectory: missingState.directory })).toThrow(
      expect.objectContaining({ code: 'store-invalid' }),
    );

    const earlyState = setup();
    const earlyCommand = createArtifactCommand(
      earlyState.project,
      'chapters/early-state.md',
      'Opening',
    );
    await earlyState.store.createArtifact(earlyCommand);
    earlyState.store.close();
    const earlyDb = new DatabaseSync(join(earlyState.directory, '.writersblock/project.sqlite3'));
    earlyDb
      .prepare('UPDATE artifact_file_states SET changed_at = ? WHERE artifact_id = ?')
      .run('2026-07-11T11:59:59.000Z', earlyCommand.artifact.id);
    earlyDb.close();
    expect(() => openWritingProjectStore({ projectDirectory: earlyState.directory })).toThrow(
      expect.objectContaining({ code: 'store-invalid' }),
    );
  });

  it('lets the first concurrent edit win and rejects stale or cross-project writes', async () => {
    const { directory, store } = setup();
    const initial = createArtifactCommand(store.manifest.project, 'chapters/one.md', 'Opening');
    await store.createArtifact(initial);
    const first = nextRecords(
      initial.artifact,
      initial.initialVersion,
      'First revision',
      '2026-07-11T12:02:00.000Z',
    );
    const stale = nextRecords(
      initial.artifact,
      initial.initialVersion,
      'Stale revision',
      '2026-07-11T12:03:00.000Z',
    );

    const results = await Promise.allSettled([
      store.commitArtifactVersion(first),
      store.commitArtifactVersion(stale),
    ]);
    expect(results[0]?.status).toBe('fulfilled');
    const staleResult = results[1];
    if (staleResult?.status !== 'rejected') throw new Error('Expected stale write rejection');
    const staleReason: unknown = staleResult.reason;
    expect(staleReason).toEqual(expect.objectContaining({ code: 'write-conflict' }));
    expect(readFileSync(join(directory, 'chapters/one.md'), 'utf8')).toBe('First revision');
    expect(store.artifacts.listVersions(initial.artifact.id)).toHaveLength(2);

    const foreignProject = createProject();
    const foreign = createArtifactCommand(foreignProject, 'foreign.md', 'Foreign');
    await expect(store.createArtifact(foreign)).rejects.toEqual(
      expect.objectContaining({ code: 'write-conflict' }),
    );
    expect(store.artifacts.list()).toHaveLength(1);
    store.close();
  });

  it('rejects case-colliding paths before staging or visible mutation', async () => {
    const { directory, store } = setup();
    const first = createArtifactCommand(store.manifest.project, 'Chapters/One.md', 'One');
    const collision = createArtifactCommand(store.manifest.project, 'chapters/one.md', 'Other');
    await store.createArtifact(first);
    await expect(store.createArtifact(collision)).rejects.toEqual(
      expect.objectContaining({ code: 'write-conflict' }),
    );
    expect(readFileSync(join(directory, 'Chapters/One.md'), 'utf8')).toBe('One');
    expect(readdirSync(join(directory, 'Chapters'))).toEqual(['One.md']);
    expect(store.artifacts.list()).toHaveLength(1);
    store.close();
  });

  it('maps pre-stage adapter failures and malformed closed commands to bounded rejections', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'writersblock-writes-'));
    directories.push(directory);
    const base = nodeProjectStoreDependencies.fileSystem;
    let failArtifactCheck = false;
    const fileSystem: ProjectFileSystem = {
      ...base,
      entryKind(path) {
        if (failArtifactCheck && path.endsWith('.md')) throw new Error('injected');
        return base.entryKind(path);
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, fileSystem });
    const value = createProject();
    const store = runtime.create({ projectDirectory: `${directory}/`, project: value });
    failArtifactCheck = true;
    const command = createArtifactCommand(value, 'chapter.md', 'Opening');
    await expect(store.createArtifact(command)).rejects.toEqual(
      expect.objectContaining({ code: 'store-io-failed' }),
    );
    expect(store.artifacts.list()).toEqual([]);
    await expect(
      store.createArtifact({ artifact: {} as Artifact, initialVersion: {} as ArtifactVersion }),
    ).rejects.toEqual(expect.objectContaining({ code: 'write-conflict' }));
    failArtifactCheck = false;
    store.close();
    await expect(
      store.createArtifact({ artifact: {} as Artifact, initialVersion: {} as ArtifactVersion }),
    ).rejects.toEqual(expect.objectContaining({ code: 'store-closed' }));
  });

  it('fsyncs each newly created parent directory before finalization', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'writersblock-writes-'));
    directories.push(directory);
    const base = nodeProjectStoreDependencies.fileSystem;
    const calls: string[] = [];
    const fileSystem: ProjectFileSystem = {
      ...base,
      makeDirectory(path) {
        calls.push(`mkdir:${relative(directory, path) || '.'}`);
        base.makeDirectory(path);
      },
      syncDirectory(path) {
        calls.push(`sync:${relative(directory, path) || '.'}`);
        base.syncDirectory(path);
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, fileSystem });
    const value = createProject();
    const store = runtime.create({ projectDirectory: directory, project: value });
    calls.length = 0;

    await store.createArtifact(createArtifactCommand(value, 'parts/chapters/one.md', 'Opening'));
    expect(calls).toEqual([
      'sync:.writersblock/staging',
      'mkdir:parts',
      'sync:.',
      'mkdir:parts/chapters',
      'sync:parts',
      'sync:parts/chapters',
      'sync:.writersblock/staging',
    ]);
    store.close();
  });

  it('preserves staged evidence when intent commit success is ambiguous', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'writersblock-writes-'));
    directories.push(directory);
    let failNextCommit = false;
    const databases: ProjectDatabaseFactory = {
      ...nodeProjectDatabaseFactory,
      open(path) {
        const db = nodeProjectDatabaseFactory.open(path);
        const exec = db.exec.bind(db);
        Object.defineProperty(db, 'exec', {
          value(sql: string) {
            exec(sql);
            if (failNextCommit && sql === 'COMMIT') {
              failNextCommit = false;
              throw new Error('ambiguous commit');
            }
          },
        });
        return db;
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, databases });
    const value = createProject();
    const store = runtime.create({ projectDirectory: directory, project: value });
    const command = createArtifactCommand(value, 'chapter.md', 'Opening');
    failNextCommit = true;
    await expect(store.createArtifact(command)).rejects.toEqual(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    expect(readdirSync(join(directory, '.writersblock/staging'))).toEqual([
      `${command.initialVersion.id}.tmp`,
    ]);
    store.close();

    const db = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(db.prepare('SELECT count(*) AS count FROM write_intents').get()?.count).toBe(1);
    db.close();
  });
});
