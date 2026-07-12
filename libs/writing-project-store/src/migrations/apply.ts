import type { DatabaseSync } from 'node:sqlite';

import { CURRENT_DATABASE_VERSION } from '../manifest.js';
import { BUNDLED_MIGRATIONS, GENERATED_DATABASE_VERSION } from './generated.js';

export const WRITERSBLOCK_APPLICATION_ID = 1_463_962_699;

export type DatabaseMigrationErrorCode =
  | 'database-invalid'
  | 'database-migration-failed'
  | 'database-version-newer';

export class DatabaseMigrationError extends Error {
  constructor(readonly code: DatabaseMigrationErrorCode) {
    super(code);
    this.name = 'DatabaseMigrationError';
  }
}

export interface MigrationResult {
  readonly previousVersion: number;
  readonly currentVersion: number;
  readonly appliedMigrationIds: readonly string[];
}

function integerPragma(db: DatabaseSync, name: 'application_id' | 'user_version'): number {
  const row = db.prepare(`PRAGMA ${name}`).get();
  const value = row === undefined ? undefined : Object.values(row)[0];
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  throw new DatabaseMigrationError('database-invalid');
}

function userTableCount(db: DatabaseSync): number {
  const row = db
    .prepare(
      "SELECT count(*) AS count FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .get();
  const value = row?.count;
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  throw new DatabaseMigrationError('database-invalid');
}

function verifyAppliedMigrations(db: DatabaseSync, currentVersion: number): void {
  let rows: Record<string, unknown>[];
  try {
    rows = db
      .prepare(
        'SELECT sequence, id, checksum, store_schema_version FROM store_migrations ORDER BY sequence',
      )
      .all();
  } catch {
    throw new DatabaseMigrationError('database-invalid');
  }

  const expected = BUNDLED_MIGRATIONS.filter(
    (migration) => migration.storeSchemaVersion <= currentVersion,
  );
  if (
    rows.length !== expected.length ||
    rows.some((row, index) => {
      const migration = expected[index];
      return (
        migration === undefined ||
        row.sequence !== migration.sequence ||
        row.id !== migration.id ||
        row.checksum !== migration.checksum ||
        row.store_schema_version !== migration.storeSchemaVersion
      );
    })
  ) {
    throw new DatabaseMigrationError('database-invalid');
  }
}

export function migrateProjectDatabase(
  db: DatabaseSync,
  appliedAt = new Date().toISOString(),
): MigrationResult {
  if (GENERATED_DATABASE_VERSION !== CURRENT_DATABASE_VERSION) {
    throw new DatabaseMigrationError('database-invalid');
  }

  const previousVersion = integerPragma(db, 'user_version');
  if (previousVersion > CURRENT_DATABASE_VERSION) {
    throw new DatabaseMigrationError('database-version-newer');
  }

  if (previousVersion === 0 && userTableCount(db) !== 0) {
    throw new DatabaseMigrationError('database-invalid');
  }
  if (previousVersion > 0) {
    if (integerPragma(db, 'application_id') !== WRITERSBLOCK_APPLICATION_ID) {
      throw new DatabaseMigrationError('database-invalid');
    }
    verifyAppliedMigrations(db, previousVersion);
  }

  const pending = BUNDLED_MIGRATIONS.filter(
    (migration) => migration.storeSchemaVersion > previousVersion,
  );
  const appliedMigrationIds: string[] = [];
  for (const migration of pending) {
    try {
      db.exec('BEGIN IMMEDIATE');
      db.exec(migration.sql);
      db.prepare(
        `INSERT INTO store_migrations
          (sequence, id, checksum, store_schema_version, applied_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        migration.sequence,
        migration.id,
        migration.checksum,
        migration.storeSchemaVersion,
        appliedAt,
      );
      db.exec(`PRAGMA user_version = ${migration.storeSchemaVersion}`);
      db.exec('COMMIT');
      appliedMigrationIds.push(migration.id);
    } catch {
      if (db.isTransaction) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Preserve the bounded migration error even if the connection is no longer usable.
        }
      }
      throw new DatabaseMigrationError('database-migration-failed');
    }
  }

  return {
    previousVersion,
    currentVersion: CURRENT_DATABASE_VERSION,
    appliedMigrationIds,
  };
}
