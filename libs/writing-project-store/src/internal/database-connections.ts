import type { DatabaseSync } from 'node:sqlite';

import { ProjectStoreError } from '../errors.js';

export function configureConnectionSafety(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA trusted_schema = OFF;
    PRAGMA busy_timeout = 5000;
  `);
  const foreignKeys = db.prepare('PRAGMA foreign_keys').get()?.foreign_keys;
  const trustedSchema = db.prepare('PRAGMA trusted_schema').get()?.trusted_schema;
  const busyTimeout = db.prepare('PRAGMA busy_timeout').get()?.timeout;
  if (foreignKeys !== 1 || trustedSchema !== 0 || busyTimeout !== 5_000) {
    throw new ProjectStoreError('store-invalid');
  }
}

export function configureReadOnlyConnection(db: DatabaseSync): void {
  configureConnectionSafety(db);
  db.exec('PRAGMA query_only = ON');
  if (db.prepare('PRAGMA query_only').get()?.query_only !== 1) {
    throw new ProjectStoreError('store-invalid');
  }
}

export function configureDatabaseDurability(db: DatabaseSync): void {
  const journalMode = db.prepare('PRAGMA journal_mode = WAL').get()?.journal_mode;
  db.exec(`
    PRAGMA synchronous = FULL;
    PRAGMA wal_autocheckpoint = 1000;
  `);
  const synchronous = db.prepare('PRAGMA synchronous').get()?.synchronous;
  const autoCheckpoint = db.prepare('PRAGMA wal_autocheckpoint').get()?.wal_autocheckpoint;
  if (journalMode !== 'wal' || synchronous !== 2 || autoCheckpoint !== 1_000) {
    throw new ProjectStoreError('store-invalid');
  }
}
