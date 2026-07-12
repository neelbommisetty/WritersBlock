import {
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  createProjectId,
  ProjectSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { ProjectBackupIdSchema } from '../src/contracts.js';
import { ProjectStoreError } from '../src/errors.js';
import {
  backupOperationDirectoryName,
  parseBackupFinalFileName,
} from '../src/internal/backup-policy.js';
import { digestOwnedRegularFile } from '../src/internal/backup-files.js';
import {
  createProjectStoreRuntime,
  nodeProjectStoreDependencies,
  type ProjectBackupPhase,
  type ProjectFileSystem,
} from '../src/testing.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-backup-'));
  directories.push(directory);
  return directory;
}

function project() {
  const timestamp = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Backup novel',
    description: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

function backupId(ordinal: number) {
  return ProjectBackupIdSchema.parse(ordinal.toString(16).padStart(32, '0'));
}

function runtime(options?: {
  readonly ids?: readonly number[];
  readonly completedPhase?: (phase: ProjectBackupPhase) => void;
}) {
  const ids = [...(options?.ids ?? [1])];
  let time = Date.parse('2026-07-11T13:00:00.000Z');
  return createProjectStoreRuntime({
    ...nodeProjectStoreDependencies,
    backup: {
      now: () => {
        const value = TimestampSchema.parse(new Date(time).toISOString());
        time += 1_000;
        return value;
      },
      createBackupId: () => backupId(ids.shift() ?? 999),
      completedPhase: options?.completedPhase,
    },
  });
}

function expectStoreCode(operation: Promise<unknown>, code: ProjectStoreError['code']) {
  return expect(operation).rejects.toEqual(expect.objectContaining({ code, message: code }));
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('verified project backups', () => {
  it('captures committed WAL content, excludes rolled-back work, and leaves Markdown unchanged', async () => {
    const directory = temporaryDirectory();
    const store = runtime().create({ projectDirectory: directory, project: project() });
    const markdownPath = join(directory, 'draft.md');
    writeFileSync(markdownPath, 'Canonical manuscript');

    const primary = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'));
    primary.exec(`
      CREATE TABLE committed_marker (value TEXT NOT NULL);
      INSERT INTO committed_marker VALUES ('committed');
      BEGIN;
      CREATE TABLE rolled_back_marker (value TEXT);
      ROLLBACK;
    `);
    primary.close();

    const beforeRevision = store.storeRevision;
    const summary = await store.createBackup();
    expect(summary.storeRevision).toBe(beforeRevision);
    expect(store.storeRevision).toBe(beforeRevision);
    expect(readFileSync(markdownPath, 'utf8')).toBe('Canonical manuscript');

    const backupDirectory = join(directory, '.writersblock/backups');
    const finalNames = readdirSync(backupDirectory).filter(
      (name) => parseBackupFinalFileName(name) !== undefined,
    );
    expect(finalNames).toHaveLength(1);
    const snapshot = new DatabaseSync(join(backupDirectory, finalNames[0]), { readOnly: true });
    expect(snapshot.prepare('SELECT value FROM committed_marker').get()?.value).toBe('committed');
    expect(
      snapshot
        .prepare("SELECT count(*) AS count FROM sqlite_schema WHERE name = 'rolled_back_marker'")
        .get()?.count,
    ).toBe(0);
    snapshot.close();
    store.close();

    const inventory = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(inventory.prepare('SELECT count(*) AS count FROM backup_snapshots').get()?.count).toBe(
      1,
    );
    inventory.close();
  });

  it.each<ProjectBackupPhase>([
    'checkpoint-completed',
    'snapshot-created',
    'snapshot-synced',
    'snapshot-hashed',
    'snapshot-verified',
    'snapshot-promoted',
    'backup-directory-synced',
    'inventory-committed',
    'retention-pruned',
  ])('preserves only complete promoted evidence when %s faults', async (phase) => {
    const directory = temporaryDirectory();
    const store = runtime({
      completedPhase(completed) {
        if (completed === phase) throw new Error('injected');
      },
    }).create({ projectDirectory: directory, project: project() });

    await expectStoreCode(store.createBackup(), 'store-io-failed');
    const names = readdirSync(join(directory, '.writersblock/backups'));
    const promoted = [
      'snapshot-promoted',
      'backup-directory-synced',
      'inventory-committed',
      'retention-pruned',
    ].includes(phase);
    expect(names.some((name) => parseBackupFinalFileName(name) !== undefined)).toBe(promoted);
    expect(names.some((name) => name.endsWith('.tmp.sqlite3'))).toBe(false);
    store.close();
  });

  it('discovers and inventories a promoted orphan on the next backup', async () => {
    const directory = temporaryDirectory();
    const faulted = runtime({
      ids: [1],
      completedPhase(phase) {
        if (phase === 'snapshot-promoted') throw new Error('injected');
      },
    }).create({ projectDirectory: directory, project: project() });
    await expectStoreCode(faulted.createBackup(), 'store-io-failed');
    faulted.close();

    const reopened = runtime({ ids: [2] }).open({ projectDirectory: directory });
    await reopened.createBackup();
    reopened.close();
    const primary = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(primary.prepare('SELECT count(*) AS count FROM backup_snapshots').get()?.count).toBe(2);
    primary.close();
  });

  it('rejects pre-existing and symlinked temporary destinations without replacing them', async () => {
    const regularDirectory = temporaryDirectory();
    const regularStore = runtime({ ids: [1] }).create({
      projectDirectory: regularDirectory,
      project: project(),
    });
    const regularTemporary = join(
      regularDirectory,
      '.writersblock/backups',
      backupOperationDirectoryName(backupId(1)),
    );
    writeFileSync(regularTemporary, 'owned by someone else');
    await expectStoreCode(regularStore.createBackup(), 'store-invalid');
    expect(readFileSync(regularTemporary, 'utf8')).toBe('owned by someone else');
    regularStore.close();

    const symlinkDirectory = temporaryDirectory();
    const symlinkStore = runtime({ ids: [2] }).create({
      projectDirectory: symlinkDirectory,
      project: project(),
    });
    const external = join(temporaryDirectory(), 'external');
    writeFileSync(external, 'external evidence');
    const symlinkTemporary = join(
      symlinkDirectory,
      '.writersblock/backups',
      backupOperationDirectoryName(backupId(2)),
    );
    symlinkSync(external, symlinkTemporary);
    await expectStoreCode(symlinkStore.createBackup(), 'store-invalid');
    expect(readFileSync(external, 'utf8')).toBe('external evidence');
    expect(existsSync(symlinkTemporary)).toBe(true);
    symlinkStore.close();
  });

  it('does not replace a final destination that appears during promotion', async () => {
    const directory = temporaryDirectory();
    const base = nodeProjectStoreDependencies.fileSystem;
    let racedTarget: string | undefined;
    const fileSystem: ProjectFileSystem = {
      ...base,
      promoteFileExclusive(source, target, expected) {
        racedTarget = target;
        writeFileSync(target, 'pre-existing final evidence');
        base.promoteFileExclusive(source, target, expected);
      },
    };
    const raceRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      fileSystem,
      backup: {
        now: () => TimestampSchema.parse('2026-07-11T13:00:00.000Z'),
        createBackupId: () => backupId(1),
      },
    });
    const store = raceRuntime.create({ projectDirectory: directory, project: project() });
    await expectStoreCode(store.createBackup(), 'store-io-failed');
    expect(racedTarget).toBeDefined();
    expect(readFileSync(racedTarget!, 'utf8')).toBe('pre-existing final evidence');
    expect(
      readdirSync(join(directory, '.writersblock/backups')).some((name) =>
        name.endsWith('.tmp.sqlite3'),
      ),
    ).toBe(false);
    store.close();
  });

  it('retains only the newest three verified snapshots', async () => {
    const directory = temporaryDirectory();
    const store = runtime({ ids: [1, 2, 3, 4] }).create({
      projectDirectory: directory,
      project: project(),
    });
    for (let index = 0; index < 4; index += 1) await store.createBackup();
    expect(store.storeRevision).toBe(0);
    store.close();

    const backupFiles = readdirSync(join(directory, '.writersblock/backups')).filter(
      (name) => parseBackupFinalFileName(name) !== undefined,
    );
    expect(backupFiles).toHaveLength(3);
    expect(backupFiles.some((name) => name.includes(backupId(1)))).toBe(false);
    const primary = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(primary.prepare('SELECT count(*) AS count FROM backup_snapshots').get()?.count).toBe(3);
    primary.close();
  });

  it('serializes concurrent backup requests through the store operation queue', async () => {
    const directory = temporaryDirectory();
    const store = runtime({ ids: [1, 2] }).create({
      projectDirectory: directory,
      project: project(),
    });
    const [first, second] = await Promise.all([store.createBackup(), store.createBackup()]);
    expect([first.id, second.id]).toEqual([backupId(1), backupId(2)]);
    expect(store.storeRevision).toBe(0);
    store.close();
  });

  it('bounds every discovery entry and rejects hard-linked snapshot candidates', async () => {
    const directory = temporaryDirectory();
    const store = runtime().create({ projectDirectory: directory, project: project() });
    const backupDirectory = join(directory, '.writersblock/backups');
    for (let index = 0; index < 257; index += 1) {
      writeFileSync(join(backupDirectory, `unknown-${index}`), 'x');
    }
    const markdown = join(directory, 'draft.md');
    writeFileSync(markdown, 'canonical');
    await expectStoreCode(store.createBackup(), 'store-invalid');
    expect(readFileSync(markdown, 'utf8')).toBe('canonical');
    store.close();

    const source = join(temporaryDirectory(), 'source.sqlite3');
    const linked = join(temporaryDirectory(), 'linked.sqlite3');
    writeFileSync(source, 'snapshot');
    linkSync(source, linked);
    expect(() => digestOwnedRegularFile(source)).toThrowError(
      expect.objectContaining({ code: 'store-io-failed' }),
    );
  });
});
