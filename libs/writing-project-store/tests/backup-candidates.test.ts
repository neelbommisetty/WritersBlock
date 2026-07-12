import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { backupFinalFileName, parseBackupFinalFileName } from '../src/internal/backup-policy.js';
import { digestOwnedRegularFile } from '../src/internal/backup-files.js';
import {
  createProjectStoreRuntime,
  inspectBackupCandidates,
  nodeProjectStoreDependencies,
  toPublicBackupSelection,
} from '../src/testing.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-candidates-'));
  directories.push(directory);
  return directory;
}

function project(name = 'Candidate novel') {
  const timestamp = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name,
    description: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

async function setupBackup(name?: string) {
  const directory = temporaryDirectory();
  const store = createProjectStoreRuntime(nodeProjectStoreDependencies).create({
    projectDirectory: directory,
    project: project(name),
  });
  await store.createBackup();
  const manifest = store.manifest;
  store.close();
  const backupDirectory = join(directory, '.writersblock/backups');
  const fileName = readdirSync(backupDirectory).find(
    (entry) => parseBackupFinalFileName(entry) !== undefined,
  );
  if (fileName === undefined) throw new Error('backup missing');
  return {
    directory,
    backupDirectory,
    manifest,
    backupPath: join(backupDirectory, fileName),
  };
}

function inspect(
  context: Awaited<ReturnType<typeof setupBackup>>,
  databases = nodeProjectStoreDependencies.databases,
) {
  return inspectBackupCandidates({
    backupDirectory: context.backupDirectory,
    databases,
    fileSystem: nodeProjectStoreDependencies.fileSystem,
    manifest: context.manifest,
  });
}

function addCandidate(
  context: Awaited<ReturnType<typeof setupBackup>>,
  idCharacter: string,
  mutate?: (database: DatabaseSync) => void,
): string {
  const temporary = join(context.backupDirectory, `candidate-${idCharacter}.sqlite3`);
  copyFileSync(context.backupPath, temporary);
  if (mutate !== undefined) {
    const database = new DatabaseSync(temporary);
    mutate(database);
    database.close();
  }
  const digest = digestOwnedRegularFile(temporary);
  const fileName = backupFinalFileName(idCharacter.repeat(32), digest.checksum);
  const final = join(context.backupDirectory, fileName);
  renameSync(temporary, final);
  return final;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('independent backup candidate discovery', () => {
  it('selects a verified candidate without the primary and exposes no path or checksum', async () => {
    const context = await setupBackup();
    unlinkSync(join(context.directory, '.writersblock/project.sqlite3'));
    const before = readFileSync(context.backupPath);

    const selection = inspect(context);
    expect(selection.status).toBe('selected');
    const publicResult = toPublicBackupSelection(selection);
    if (publicResult.status !== 'selected') throw new Error('selection missing');
    expect(publicResult.backup.schemaVersion).toBe(3);
    expect(publicResult.backup.storeRevision).toBe(0);
    expect(publicResult.backup).not.toHaveProperty('path');
    expect(publicResult.backup).not.toHaveProperty('checksum');
    expect(publicResult.backup).not.toHaveProperty('projectId');
    expect(readFileSync(context.backupPath)).toEqual(before);
  });

  it('selects only a unique highest revision and fails closed on a tie', async () => {
    const context = await setupBackup();
    addCandidate(context, 'a', (database) => {
      database.prepare('UPDATE store_metadata SET store_revision = 5').run();
    });
    const selected = inspect(context);
    expect(selected.status).toBe('selected');
    if (selected.status !== 'selected') throw new Error('selection missing');
    expect(selected.candidate.summary.storeRevision).toBe(5);

    addCandidate(context, 'b', (database) => {
      database.prepare('UPDATE store_metadata SET store_revision = 5').run();
    });
    const tied = inspect(context);
    expect(tied.status).toBe('ambiguous');
    if (tied.status !== 'ambiguous') throw new Error('tie missing');
    expect(tied.candidates).toHaveLength(2);
    expect(tied.candidates.every((candidate) => candidate.summary.storeRevision === 5)).toBe(true);
  });

  it('blocks selection for newer or unavailable evidence', async () => {
    const newer = await setupBackup();
    addCandidate(newer, 'c', (database) => database.exec('PRAGMA user_version = 4'));
    expect(inspect(newer)).toEqual({ status: 'newer' });

    const unavailable = await setupBackup();
    expect(
      inspect(unavailable, {
        ...nodeProjectStoreDependencies.databases,
        openReadOnly() {
          throw Object.assign(new Error('injected'), { errcode: 10 });
        },
      }),
    ).toEqual({ status: 'unavailable' });
  });

  it('fails closed before an attacker-controlled candidate set exceeds the hash budget', async () => {
    const context = await setupBackup();
    const names = ['5', '6', '7', '8'].map((character) =>
      backupFinalFileName(character.repeat(32), `sha256:${character.repeat(64)}`),
    );
    let databaseOpenCount = 0;

    const result = inspectBackupCandidates({
      backupDirectory: context.backupDirectory,
      databases: {
        ...nodeProjectStoreDependencies.databases,
        openReadOnly(path) {
          databaseOpenCount += 1;
          return nodeProjectStoreDependencies.databases.openReadOnly(path);
        },
      },
      fileSystem: {
        ...nodeProjectStoreDependencies.fileSystem,
        entryKind(path) {
          return path === context.backupDirectory ? 'directory' : 'file';
        },
        listDirectoryBounded() {
          return { entries: names, overflow: false };
        },
        ownedRegularFileSize() {
          return 300 * 1024 * 1024;
        },
      },
      manifest: context.manifest,
    });

    expect(result).toEqual({ status: 'invalid' });
    expect(databaseOpenCount).toBe(0);
  });

  it('rejects checksum, SQLite, project, migration, FK, and FTS drift without mutation', async () => {
    const context = await setupBackup();
    writeFileSync(
      join(
        context.backupDirectory,
        backupFinalFileName('d'.repeat(32), `sha256:${'0'.repeat(64)}`),
      ),
      'truncated',
    );
    addCandidate(context, 'e', (database) => {
      database
        .prepare("UPDATE store_migrations SET checksum = 'sha256:' || printf('%064d', 0)")
        .run();
    });
    addCandidate(context, 'f', (database) => {
      database.exec('PRAGMA foreign_keys = OFF');
      database.prepare('UPDATE store_metadata SET project_id = ?').run(createProjectId());
    });
    addCandidate(context, '1', (database) => {
      database.prepare("INSERT INTO artifact_search VALUES ('ghost', 'Ghost', 'Ghost')").run();
    });
    const other = await setupBackup('Other project');
    const otherDigest = digestOwnedRegularFile(other.backupPath);
    copyFileSync(
      other.backupPath,
      join(context.backupDirectory, backupFinalFileName('2'.repeat(32), otherDigest.checksum)),
    );
    const external = join(temporaryDirectory(), 'external.sqlite3');
    writeFileSync(external, 'external');
    symlinkSync(
      external,
      join(
        context.backupDirectory,
        backupFinalFileName('3'.repeat(32), `sha256:${'3'.repeat(64)}`),
      ),
    );

    const before = new Map(
      readdirSync(context.backupDirectory).map((name) => [
        name,
        nodeProjectStoreDependencies.fileSystem.entryKind(join(context.backupDirectory, name)) ===
        'file'
          ? readFileSync(join(context.backupDirectory, name))
          : undefined,
      ]),
    );
    const result = inspect(context);
    expect(result.status).toBe('selected');
    for (const [name, bytes] of before) {
      if (bytes !== undefined) {
        expect(readFileSync(join(context.backupDirectory, name))).toEqual(bytes);
      }
    }
  });

  it('rejects a structurally valid snapshot with a pending write intent', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const runtime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      completedWritePhase(phase) {
        if (phase === 'intent-committed') throw new Error('injected');
      },
    });
    const store = runtime.create({ projectDirectory: directory, project: value });
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const content = 'Pending content';
    const createdAt = TimestampSchema.parse('2026-07-11T13:00:00.000Z');
    const artifact = ArtifactSchema.parse({
      schemaVersion: 1,
      kind: 'artifact',
      id: artifactId,
      projectId: value.id,
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      title: 'Pending',
      relativePath: 'pending.md',
      canonicalStatus: 'canonical',
      lifecycleStatus: 'active',
      currentVersionId: versionId,
      createdAt,
      updatedAt: createdAt,
    });
    const initialVersion = ArtifactVersionSchema.parse({
      schemaVersion: 1,
      kind: 'artifact-version',
      id: versionId,
      projectId: value.id,
      artifactId,
      ordinal: 1,
      parentVersionId: null,
      content,
      contentHash: hashContent(content),
      origin: { type: 'writer-edit' },
      createdAt,
    });
    await expect(store.createArtifact({ artifact, initialVersion })).rejects.toBeDefined();
    const manifest = store.manifest;
    store.close();

    const backupDirectory = join(directory, '.writersblock/backups');
    const temporary = join(backupDirectory, 'pending.sqlite3');
    const primary = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'));
    primary.prepare('VACUUM INTO ?').run(temporary);
    primary.close();
    const digest = digestOwnedRegularFile(temporary);
    renameSync(
      temporary,
      join(backupDirectory, backupFinalFileName('4'.repeat(32), digest.checksum)),
    );

    expect(
      inspectBackupCandidates({
        backupDirectory,
        databases: nodeProjectStoreDependencies.databases,
        fileSystem: nodeProjectStoreDependencies.fileSystem,
        manifest,
      }),
    ).toEqual({ status: 'invalid' });
  });
});
