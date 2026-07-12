import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

interface RuntimeBaseline {
  development: { nodeVersion: string };
  electronRuntime: { embeddedNodeVersion: string };
  persistenceRuntime: {
    developmentSqliteVersion: string;
    electronSqliteVersion: string;
  };
}

type Phase = 'create' | 'mutate' | 'verify';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baseline = JSON.parse(
  readFileSync(resolve(root, 'config/desktop-toolchain-baseline.json'), 'utf8'),
) as RuntimeBaseline;

function scalar(db: DatabaseSync, sql: string, parameter?: string): string {
  const row = parameter === undefined ? db.prepare(sql).get() : db.prepare(sql).get(parameter);
  const value = row === undefined ? undefined : Object.values(row)[0];
  if (typeof value !== 'string') throw new Error('sqlite-probe-unexpected-result');
  return value;
}

function openDatabase(path: string, readOnly = false): DatabaseSync {
  return new DatabaseSync(path, {
    allowExtension: false,
    enableDoubleQuotedStringLiterals: false,
    enableForeignKeyConstraints: true,
    readOnly,
    timeout: 5_000,
  });
}

function assertRuntime(phase: Phase, db: DatabaseSync): void {
  const electronPhase = phase === 'mutate';
  const expectedNode = electronPhase
    ? baseline.electronRuntime.embeddedNodeVersion
    : baseline.development.nodeVersion;
  const expectedSqlite = electronPhase
    ? baseline.persistenceRuntime.electronSqliteVersion
    : baseline.persistenceRuntime.developmentSqliteVersion;
  if (
    process.versions.node !== expectedNode ||
    scalar(db, 'SELECT sqlite_version()') !== expectedSqlite
  ) {
    throw new Error('sqlite-probe-runtime-drift');
  }
}

function create(dbPath: string): void {
  const db = openDatabase(dbPath);
  try {
    assertRuntime('create', db);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA trusted_schema = OFF;
      CREATE TABLE store_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE artifact_versions (
        id TEXT PRIMARY KEY,
        artifact_id TEXT NOT NULL,
        ordinal INTEGER NOT NULL,
        markdown TEXT NOT NULL,
        UNIQUE (artifact_id, ordinal)
      ) STRICT;
      CREATE VIRTUAL TABLE artifact_search USING fts5(version_id UNINDEXED, markdown);
      BEGIN IMMEDIATE;
      INSERT INTO store_metadata VALUES ('schema_version', '1');
      INSERT INTO artifact_versions VALUES ('version-1', 'artifact-1', 1, 'First draft');
      INSERT INTO artifact_search VALUES ('version-1', 'First draft');
      COMMIT;
      BEGIN IMMEDIATE;
      INSERT INTO artifact_versions VALUES ('rolled-back', 'artifact-1', 2, 'discarded');
      ROLLBACK;
    `);
    if (scalar(db, 'SELECT CAST(count(*) AS TEXT) FROM artifact_versions') !== '1') {
      throw new Error('sqlite-probe-rollback-failed');
    }
  } finally {
    db.close();
  }
}

function mutate(dbPath: string, backupPath: string): void {
  const db = openDatabase(dbPath);
  try {
    assertRuntime('mutate', db);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO artifact_versions VALUES (?, ?, ?, ?)').run(
        'version-2',
        'artifact-1',
        2,
        'Second draft',
      );
      db.prepare('INSERT INTO artifact_search VALUES (?, ?)').run('version-2', 'Second draft');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    db.prepare('VACUUM INTO ?').run(backupPath);
  } finally {
    db.close();
  }
}

function verifyDatabase(path: string): void {
  const db = openDatabase(path, true);
  try {
    if (
      scalar(db, 'PRAGMA quick_check') !== 'ok' ||
      scalar(db, 'SELECT CAST(count(*) AS TEXT) FROM artifact_versions') !== '2' ||
      scalar(
        db,
        'SELECT CAST(count(*) AS TEXT) FROM artifact_search WHERE artifact_search MATCH ?',
        'Second',
      ) !== '1'
    ) {
      throw new Error('sqlite-probe-integrity-failed');
    }
  } finally {
    db.close();
  }
}

function verify(dbPath: string, backupPath: string): void {
  const db = openDatabase(dbPath, true);
  try {
    assertRuntime('verify', db);
  } finally {
    db.close();
  }
  verifyDatabase(dbPath);
  verifyDatabase(backupPath);
}

function runChild(executable: string, phase: Phase, dbPath: string, backupPath: string): void {
  const result = spawnSync(
    executable,
    ['--experimental-strip-types', fileURLToPath(import.meta.url), phase, dbPath, backupPath],
    {
      cwd: root,
      encoding: 'utf8',
      env: phase === 'mutate' ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
    },
  );
  if (result.status !== 0) {
    throw new Error(`sqlite-probe-${phase}-failed`);
  }
}

function orchestrate(): void {
  if (process.versions.node !== baseline.development.nodeVersion) {
    throw new Error('sqlite-probe-development-node-drift');
  }
  const electron = resolve(root, 'apps/desktop/node_modules/.bin/electron');
  if (!existsSync(electron)) throw new Error('sqlite-probe-electron-missing');

  const directory = mkdtempSync(join(tmpdir(), 'writersblock-sqlite-probe-'));
  const dbPath = join(directory, 'project.sqlite');
  const backupPath = join(directory, 'project.backup.sqlite');
  try {
    runChild(process.execPath, 'create', dbPath, backupPath);
    runChild(electron, 'mutate', dbPath, backupPath);
    runChild(process.execPath, 'verify', dbPath, backupPath);
    process.stdout.write(
      `SQLite runtime compatibility verified: Node ${baseline.development.nodeVersion} / Electron Node ${baseline.electronRuntime.embeddedNodeVersion}.\n`,
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

const [phase, dbPath, backupPath] = process.argv.slice(2) as [Phase?, string?, string?];
if (phase === undefined) {
  orchestrate();
} else if (dbPath !== undefined && backupPath !== undefined) {
  if (phase === 'create') create(dbPath);
  else if (phase === 'mutate') mutate(dbPath, backupPath);
  else if (phase === 'verify') verify(dbPath, backupPath);
  else throw new Error('sqlite-probe-phase-invalid');
} else {
  throw new Error('sqlite-probe-arguments-invalid');
}
