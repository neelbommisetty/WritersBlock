import type { DatabaseSync } from 'node:sqlite';

import { ProjectStoreError } from '../errors.js';

export function readStoreRevision(database: DatabaseSync): number {
  const value = database
    .prepare('SELECT store_revision FROM store_metadata WHERE slot = 1')
    .get()?.store_revision;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new ProjectStoreError('store-invalid');
  }
  return value;
}

export function advanceStoreRevision(database: DatabaseSync): number {
  const result = database
    .prepare('UPDATE store_metadata SET store_revision = store_revision + 1 WHERE slot = 1')
    .run();
  if (result.changes !== 1) throw new ProjectStoreError('store-invalid');
  return readStoreRevision(database);
}
