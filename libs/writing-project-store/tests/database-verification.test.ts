import { DatabaseSync } from 'node:sqlite';

import {
  createProjectId,
  ProjectSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { ProjectStoreError } from '../src/errors.js';
import {
  classifySqliteFailure,
  verifyProjectDatabaseReadOnly,
} from '../src/internal/database-verification.js';
import { createProjectManifest } from '../src/manifest.js';
import { migrateProjectDatabase } from '../src/migrations/apply.js';

const databases: DatabaseSync[] = [];

function openDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  databases.push(db);
  return db;
}

function initializedDatabase() {
  const db = openDatabase();
  migrateProjectDatabase(db, '2026-07-11T12:00:00.000Z');
  const createdAt = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
  const project = ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Verified project',
    description: null,
    createdAt,
    updatedAt: createdAt,
  });
  db.exec('BEGIN IMMEDIATE');
  db.prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)').run(
    1,
    project.id,
    project.schemaVersion,
    JSON.stringify(project),
    project.createdAt,
    project.updatedAt,
  );
  db.prepare(
    `INSERT INTO store_metadata
      (slot, format, schema_version, project_id, created_at, store_revision)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(1, 'writersblock-project-store', 6, project.id, project.createdAt, 7);
  db.exec('COMMIT');
  return { db, manifest: createProjectManifest(project) };
}

afterEach(() => {
  while (databases.length > 0) databases.pop()?.close();
});

describe('read-only database verification', () => {
  it('returns a validated graph and store revision without changing the database', () => {
    const { db, manifest } = initializedDatabase();
    const before = db.prepare('SELECT * FROM store_metadata').get();

    expect(verifyProjectDatabaseReadOnly(db, manifest)).toMatchObject({
      graph: { project: manifest.project, artifacts: [], artifactVersions: [] },
      fileStates: [],
      storeRevision: 7,
      writeIntentCount: 0,
    });
    expect(db.prepare('SELECT * FROM store_metadata').get()).toEqual(before);
  });

  it('rejects a migration ledger that differs from the bundled registry', () => {
    const { db, manifest } = initializedDatabase();
    db.prepare("UPDATE store_migrations SET checksum = 'sha256:' || printf('%064d', 0)").run();

    expect(() => verifyProjectDatabaseReadOnly(db, manifest)).toThrowError(
      new ProjectStoreError('store-invalid'),
    );
  });

  it('classifies primary and extended SQLite result codes numerically', () => {
    expect(classifySqliteFailure({ errcode: 5 })).toBe('locked');
    expect(classifySqliteFailure({ errcode: 6 | (3 << 8) })).toBe('locked');
    expect(classifySqliteFailure({ errcode: 11 })).toBe('corrupt');
    expect(classifySqliteFailure({ errcode: 26 | (2 << 8) })).toBe('corrupt');
    expect(classifySqliteFailure({ errcode: 10 })).toBe('io');
    expect(classifySqliteFailure({ errcode: 14 | (2 << 8) })).toBe('io');
    expect(classifySqliteFailure({ errcode: 1 })).toBe('unknown');
    expect(classifySqliteFailure({ code: 'SQLITE_BUSY' })).toBe('unknown');
  });
});
