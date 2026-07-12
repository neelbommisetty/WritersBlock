import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  linkSync,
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
import type { DatabaseSync } from 'node:sqlite';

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

import { backupFinalFileName } from '../src/internal/backup-policy.js';
import { digestOwnedRegularFile } from '../src/internal/backup-files.js';
import {
  createProjectStoreRuntime,
  nodeProjectStoreDependencies,
  type ProjectDatabaseFactory,
} from '../src/testing.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-startup-'));
  directories.push(directory);
  return directory;
}

function project() {
  const timestamp = TimestampSchema.parse('2026-07-11T18:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Startup recovery novel',
    description: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

async function projectWithBackup() {
  const directory = temporaryDirectory();
  const hidden = join(directory, '.writersblock');
  const database = join(hidden, 'project.sqlite3');
  const backups = join(hidden, 'backups');
  const runtime = createProjectStoreRuntime(nodeProjectStoreDependencies);
  const store = runtime.create({ projectDirectory: directory, project: project() });
  const backup = await store.createBackup();
  store.close();
  const backupName = readdirSync(backups).find((name) => name.startsWith(`backup-${backup.id}-`));
  if (backupName === undefined) throw new Error('backup missing');
  return {
    directory,
    hidden,
    database,
    backups,
    backup,
    backupPath: join(backups, backupName),
    runtime,
  };
}

function expectStoreCode(operation: () => unknown, code: string): void {
  expect(operation).toThrow(expect.objectContaining({ code }));
}

function instrumentCheckpoints(
  database: DatabaseSync,
  calls: string[],
  options?: { readonly passiveBusy?: boolean; readonly truncateBusy?: () => boolean },
): DatabaseSync {
  const prepare = database.prepare.bind(database);
  Object.defineProperty(database, 'prepare', {
    value(sql: string) {
      if (sql === 'PRAGMA wal_checkpoint(PASSIVE)') {
        calls.push('PASSIVE');
        if (options?.passiveBusy) return { get: () => ({ busy: 1, log: 2, checkpointed: 1 }) };
      }
      if (sql === 'PRAGMA wal_checkpoint(TRUNCATE)') {
        calls.push('TRUNCATE');
        if (options?.truncateBusy?.()) {
          return { get: () => ({ busy: 1, log: 1, checkpointed: 0 }) };
        }
      }
      return prepare(sql);
    },
  });
  return database;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('corruption-safe startup integration', () => {
  it('reports normal startup and performs PASSIVE then TRUNCATE checkpoints', async () => {
    const context = await projectWithBackup();
    const calls: string[] = [];
    const databases: ProjectDatabaseFactory = {
      ...nodeProjectStoreDependencies.databases,
      open(path) {
        return instrumentCheckpoints(nodeProjectStoreDependencies.databases.open(path), calls);
      },
    };
    const runtime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      databases,
      projectFiles: {
        scan(path, limits) {
          calls.push('SCAN');
          return nodeProjectStoreDependencies.projectFiles.scan(path, limits);
        },
      },
    });
    const store = runtime.open({ projectDirectory: context.directory });
    expect(store.startup).toEqual({ status: 'normal' });
    expect(calls).toEqual(['SCAN', 'PASSIVE']);
    store.close();
    expect(calls).toEqual(['SCAN', 'PASSIVE', 'TRUNCATE']);
  });

  it('restores a uniquely verified backup for corrupt and missing primaries', async () => {
    const corrupt = await projectWithBackup();
    const markdown = join(corrupt.directory, 'newer.md');
    writeFileSync(markdown, 'Newer canonical Markdown');
    const backupBytes = readFileSync(corrupt.backupPath);
    writeFileSync(corrupt.database, 'recognized corrupt primary');

    const restored = corrupt.runtime.open({ projectDirectory: corrupt.directory });
    expect(restored.startup).toEqual({
      status: 'restored',
      backupId: corrupt.backup.id,
      primaryPreserved: true,
    });
    expect(restored.artifacts.list().map((artifact) => artifact.relativePath)).toContain(
      'newer.md',
    );
    expect(readFileSync(markdown, 'utf8')).toBe('Newer canonical Markdown');
    expect(readFileSync(corrupt.backupPath)).toEqual(backupBytes);
    restored.close();
    const repeated = corrupt.runtime.open({ projectDirectory: corrupt.directory });
    expect(repeated.startup).toEqual({ status: 'normal' });
    repeated.close();

    const missing = await projectWithBackup();
    unlinkSync(missing.database);
    const recoveredMissing = missing.runtime.open({ projectDirectory: missing.directory });
    expect(recoveredMissing.startup).toEqual({
      status: 'restored',
      backupId: missing.backup.id,
      primaryPreserved: false,
    });
    recoveredMissing.close();
  });

  it('fails closed for no backup, invalid backup, and tied candidates', async () => {
    const noBackupDirectory = temporaryDirectory();
    const runtime = createProjectStoreRuntime(nodeProjectStoreDependencies);
    const noBackup = runtime.create({ projectDirectory: noBackupDirectory, project: project() });
    noBackup.close();
    const noBackupPrimary = join(noBackupDirectory, '.writersblock/project.sqlite3');
    writeFileSync(noBackupPrimary, 'corrupt without backup');
    expectStoreCode(() => runtime.open({ projectDirectory: noBackupDirectory }), 'store-corrupt');

    const invalid = await projectWithBackup();
    writeFileSync(invalid.backupPath, 'invalid backup');
    writeFileSync(invalid.database, 'corrupt primary');
    expectStoreCode(
      () => invalid.runtime.open({ projectDirectory: invalid.directory }),
      'store-corrupt',
    );

    const tied = await projectWithBackup();
    const duplicate = join(tied.backups, 'duplicate.sqlite3');
    copyFileSync(tied.backupPath, duplicate);
    const digest = digestOwnedRegularFile(duplicate);
    const tiedPath = join(tied.backups, backupFinalFileName('f'.repeat(32), digest.checksum));
    nodeProjectStoreDependencies.fileSystem.rename(duplicate, tiedPath);
    writeFileSync(tied.database, 'corrupt primary');
    const primaryBefore = readFileSync(tied.database);
    expectStoreCode(
      () => tied.runtime.open({ projectDirectory: tied.directory }),
      'store-recovery-required',
    );
    expect(readFileSync(tied.database)).toEqual(primaryBefore);
  });

  it('never restores for newer, unavailable, locked, or wrong-identity evidence', async () => {
    const newer = await projectWithBackup();
    const newerDatabase = nodeProjectStoreDependencies.databases.open(newer.backupPath);
    newerDatabase.exec('PRAGMA user_version = 7');
    newerDatabase.close();
    const newerDigest = digestOwnedRegularFile(newer.backupPath);
    const newerPath = join(
      newer.backups,
      backupFinalFileName(newer.backup.id, newerDigest.checksum),
    );
    renameSync(newer.backupPath, newerPath);
    writeFileSync(newer.database, 'corrupt primary');
    expectStoreCode(
      () => newer.runtime.open({ projectDirectory: newer.directory }),
      'store-version-newer',
    );

    const unavailable = await projectWithBackup();
    writeFileSync(unavailable.database, 'corrupt primary');
    const unavailableRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      databases: {
        ...nodeProjectStoreDependencies.databases,
        openReadOnly(path) {
          if (path.startsWith(unavailable.backups)) {
            throw Object.assign(new Error('injected'), { errcode: 10 });
          }
          return nodeProjectStoreDependencies.databases.openReadOnly(path);
        },
      },
    });
    expectStoreCode(
      () => unavailableRuntime.open({ projectDirectory: unavailable.directory }),
      'store-io-failed',
    );

    const locked = await projectWithBackup();
    const lockedRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      databases: {
        ...nodeProjectStoreDependencies.databases,
        openReadOnly() {
          throw Object.assign(new Error('injected'), { errcode: 5 });
        },
      },
    });
    expectStoreCode(
      () => lockedRuntime.open({ projectDirectory: locked.directory }),
      'store-locked',
    );

    const wrongIdentity = await projectWithBackup();
    const external = join(temporaryDirectory(), 'linked-primary.sqlite3');
    writeFileSync(external, 'wrong identity');
    unlinkSync(wrongIdentity.database);
    linkSync(external, wrongIdentity.database);
    expectStoreCode(
      () => wrongIdentity.runtime.open({ projectDirectory: wrongIdentity.directory }),
      'store-invalid',
    );
    expect(readFileSync(external, 'utf8')).toBe('wrong identity');

    const unsafeMissing = await projectWithBackup();
    unlinkSync(unsafeMissing.database);
    const externalWal = join(temporaryDirectory(), 'external-wal');
    writeFileSync(externalWal, 'external wal evidence');
    symlinkSync(externalWal, `${unsafeMissing.database}-wal`);
    expectStoreCode(
      () => unsafeMissing.runtime.open({ projectDirectory: unsafeMissing.directory }),
      'store-invalid',
    );
    expect(readFileSync(externalWal, 'utf8')).toBe('external wal evidence');
    expect(existsSync(join(unsafeMissing.hidden, 'recovery'))).toBe(false);
  });

  it('treats PASSIVE busy as nonfatal and leaves a TRUNCATE-busy store open for retry', async () => {
    const context = await projectWithBackup();
    let truncateBusy = true;
    const calls: string[] = [];
    const databases: ProjectDatabaseFactory = {
      ...nodeProjectStoreDependencies.databases,
      open(path) {
        return instrumentCheckpoints(nodeProjectStoreDependencies.databases.open(path), calls, {
          passiveBusy: true,
          truncateBusy: () => truncateBusy,
        });
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, databases });
    const store = runtime.open({ projectDirectory: context.directory });
    expect(store.startup).toEqual({ status: 'normal' });
    expectStoreCode(() => store.close(), 'store-locked');
    expect(store.projects.get().id).toBeDefined();
    truncateBusy = false;
    store.close();
    expect(() => store.close()).not.toThrow();
  });

  it('recovers an interrupted write intent created after a restored startup', async () => {
    const context = await projectWithBackup();
    writeFileSync(context.database, 'corrupt primary');
    const faultingRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      completedWritePhase(phase) {
        if (phase === 'intent-committed') throw new Error('injected intent crash');
      },
    });
    const restored = faultingRuntime.open({ projectDirectory: context.directory });
    expect(restored.startup.status).toBe('restored');
    const projectId = restored.projects.get().id;
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const content = 'Recovered intent Markdown';
    const createdAt = TimestampSchema.parse('2026-07-11T18:30:00.000Z');
    const artifact = ArtifactSchema.parse({
      schemaVersion: 1,
      kind: 'artifact',
      id: artifactId,
      projectId,
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      title: 'Recovered intent',
      relativePath: 'intent.md',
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
      projectId,
      artifactId,
      ordinal: 1,
      parentVersionId: null,
      content,
      contentHash: hashContent(content),
      origin: { type: 'writer-edit' },
      createdAt,
    });
    await expect(restored.createArtifact({ artifact, initialVersion })).rejects.toBeDefined();
    restored.close();

    const recovered = context.runtime.open({ projectDirectory: context.directory });
    expect(recovered.startup).toEqual({ status: 'normal' });
    expect(recovered.artifacts.get(artifactId)).toEqual(artifact);
    expect(readFileSync(join(context.directory, 'intent.md'), 'utf8')).toBe(content);
    recovered.close();
  });
});
