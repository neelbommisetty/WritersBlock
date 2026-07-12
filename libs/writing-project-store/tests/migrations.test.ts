import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  DecisionSchema,
  createArtifactId,
  createArtifactVersionId,
  createDecisionId,
  createProjectId,
  createRevisionProposalId,
  hashContent,
  ProjectSchema,
  projectRelativeMarkdownPathKey,
  TimestampSchema,
  type Artifact,
  type ArtifactVersion,
  type Project,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { DatabaseMigrationError, migrateProjectDatabase } from '../src/migrations/apply.js';
import { BUNDLED_MIGRATIONS } from '../src/migrations/generated.js';

const databases: DatabaseSync[] = [];

function openDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:', {
    allowExtension: false,
    enableDoubleQuotedStringLiterals: false,
    enableForeignKeyConstraints: true,
  });
  databases.push(db);
  return db;
}

function pragma(db: DatabaseSync, name: 'application_id' | 'user_version'): number {
  const row = db.prepare(`PRAGMA ${name}`).get();
  const value = row === undefined ? undefined : Object.values(row)[0];
  if (typeof value !== 'number') throw new Error('Expected numeric pragma');
  return value;
}

function schemaNames(db: DatabaseSync): string[] {
  return db
    .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => String(row.name));
}

interface CoreRecords {
  readonly project: Project;
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
}

function createCoreRecords(): CoreRecords {
  const createdAt = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
  const projectId = createProjectId();
  const artifactId = createArtifactId();
  const versionId = createArtifactVersionId();
  const content = 'Opening line';
  const project = ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: projectId,
    name: 'Portable novel',
    description: null,
    createdAt,
    updatedAt: createdAt,
    futureProjectField: 'preserved',
  });
  const version = ArtifactVersionSchema.parse({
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
    futureVersionField: 'preserved',
  });
  const artifact = ArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'artifact',
    id: artifactId,
    projectId,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    title: 'Chapter one',
    relativePath: 'chapters/one.md',
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: versionId,
    createdAt,
    updatedAt: createdAt,
  });
  return { project, artifact, version };
}

function insertCoreRecords(db: DatabaseSync, records: CoreRecords): void {
  const { project, artifact, version } = records;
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
  ).run(1, 'writersblock-project-store', 4, project.id, project.createdAt, 0);
  db.prepare('INSERT INTO artifacts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    artifact.id,
    artifact.projectId,
    artifact.schemaVersion,
    artifact.artifactType.key,
    artifact.relativePath,
    projectRelativeMarkdownPathKey(artifact.relativePath),
    artifact.currentVersionId,
    artifact.canonicalStatus,
    artifact.lifecycleStatus,
    JSON.stringify(artifact),
    artifact.createdAt,
    artifact.updatedAt,
  );
  db.prepare('INSERT INTO artifact_versions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    version.id,
    version.projectId,
    version.artifactId,
    version.schemaVersion,
    version.ordinal,
    version.parentVersionId,
    version.contentHash,
    version.origin.type,
    JSON.stringify(version),
    version.createdAt,
  );
  db.exec('COMMIT');
}

afterEach(() => {
  while (databases.length > 0) databases.pop()?.close();
});

describe('generated project-store migrations', () => {
  it('upgrades schema v6 without losing an existing proposal decision', () => {
    const db = openDatabase();
    const migrations = BUNDLED_MIGRATIONS.slice(0, 6);
    for (const migration of migrations) {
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
        '2026-07-11T12:00:00.000Z',
      );
    }
    db.exec('PRAGMA user_version = 6; PRAGMA foreign_keys = OFF;');
    const records = createCoreRecords();
    insertCoreRecords(db, records);
    db.prepare('UPDATE store_metadata SET schema_version = 6').run();
    const proposalId = createRevisionProposalId();
    const decision = DecisionSchema.parse({
      schemaVersion: 1,
      kind: 'decision',
      id: createDecisionId(),
      projectId: records.project.id,
      decisionType: 'reject-proposal',
      target: { type: 'proposal', proposalId },
      status: 'committed',
      actor: { type: 'writer' },
      reason: 'Keep the original.',
      resultVersionId: null,
      createdAt: records.project.createdAt,
      updatedAt: records.project.updatedAt,
    });
    const fingerprint = `sha256:${'a'.repeat(64)}`;
    const proposalJson = {
      kind: 'revision-proposal',
      id: proposalId,
      projectId: records.project.id,
      targetArtifactId: records.artifact.id,
      baseVersionId: records.version.id,
      provenance: { runId: 'run-v6', instructionMessageId: 'message-v6' },
      schemaVersion: 1,
      status: 'rejected',
      fingerprint,
      createdAt: records.project.createdAt,
      updatedAt: records.project.updatedAt,
    };
    db.prepare(
      `INSERT INTO revision_proposals
        (id, project_id, target_artifact_id, base_version_id, provenance_run_id,
         provenance_instruction_message_id, schema_version, status, fingerprint, record_json,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      proposalId,
      records.project.id,
      records.artifact.id,
      records.version.id,
      'run-v6',
      'message-v6',
      1,
      'rejected',
      fingerprint,
      JSON.stringify(proposalJson),
      records.project.createdAt,
      records.project.updatedAt,
    );
    db.prepare(
      `INSERT INTO decisions
        (id, project_id, proposal_id, schema_version, decision_type, status, result_version_id,
         record_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      decision.id,
      decision.projectId,
      proposalId,
      decision.schemaVersion,
      decision.decisionType,
      decision.status,
      null,
      JSON.stringify(decision),
      decision.createdAt,
      decision.updatedAt,
    );

    expect(migrateProjectDatabase(db)).toMatchObject({
      previousVersion: 6,
      currentVersion: 7,
      appliedMigrationIds: ['0007-version-decisions'],
    });
    expect(db.prepare('SELECT record_json FROM decisions').get()?.record_json).toBe(
      JSON.stringify(decision),
    );
  });

  it('bundles deterministic checksums and applies the migration chain once', () => {
    BUNDLED_MIGRATIONS.forEach((migration) => {
      expect(migration.checksum).toBe(
        `sha256:${createHash('sha256').update(migration.sql).digest('hex')}`,
      );
    });

    const db = openDatabase();
    expect(BUNDLED_MIGRATIONS.slice(0, 2).map(({ checksum }) => checksum)).toEqual([
      'sha256:25d6b5da10441eb8fb97e68045323925bfd679a10d9b3f4e9992e28bab07b5cf',
      'sha256:33428909120bd19b9f7f75ad1c900c3b58d94835f04a519873e14ff9301570be',
    ]);
    expect(migrateProjectDatabase(db, '2026-07-11T12:00:00.000Z')).toEqual({
      previousVersion: 0,
      currentVersion: 7,
      appliedMigrationIds: [
        '0001-initial',
        '0002-store-revision',
        '0003-verified-backup-inventory',
        '0004-agent-history',
        '0005-revision-proposals',
        '0006-proposal-decisions',
        '0007-version-decisions',
      ],
    });
    expect(migrateProjectDatabase(db, '2026-07-11T13:00:00.000Z')).toEqual({
      previousVersion: 7,
      currentVersion: 7,
      appliedMigrationIds: [],
    });
    expect(pragma(db, 'application_id')).toBe(1_463_962_699);
    expect(pragma(db, 'user_version')).toBe(7);
    expect(schemaNames(db)).toEqual(
      expect.arrayContaining([
        'artifact_search',
        'artifact_file_states',
        'artifact_versions',
        'artifacts',
        'backup_snapshots',
        'conversations',
        'messages',
        'agent_runs',
        'revision_proposals',
        'decisions',
        'projects',
        'store_metadata',
        'store_migrations',
        'write_intents',
      ]),
    );
  });

  it('upgrades an append-only v1 store with revision zero', () => {
    const db = openDatabase();
    const initial = BUNDLED_MIGRATIONS[0];
    db.exec(initial.sql);
    db.prepare(
      `INSERT INTO store_migrations
        (sequence, id, checksum, store_schema_version, applied_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      initial.sequence,
      initial.id,
      initial.checksum,
      initial.storeSchemaVersion,
      '2026-07-11T12:00:00.000Z',
    );
    db.exec('PRAGMA user_version = 1');
    const records = createCoreRecords();
    db.prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)').run(
      1,
      records.project.id,
      records.project.schemaVersion,
      JSON.stringify(records.project),
      records.project.createdAt,
      records.project.updatedAt,
    );
    db.prepare('INSERT INTO store_metadata VALUES (?, ?, ?, ?, ?)').run(
      1,
      'writersblock-project-store',
      1,
      records.project.id,
      records.project.createdAt,
    );

    expect(migrateProjectDatabase(db, '2026-07-11T13:00:00.000Z')).toEqual({
      previousVersion: 1,
      currentVersion: 7,
      appliedMigrationIds: [
        '0002-store-revision',
        '0003-verified-backup-inventory',
        '0004-agent-history',
        '0005-revision-proposals',
        '0006-proposal-decisions',
        '0007-version-decisions',
      ],
    });
    expect(db.prepare('SELECT schema_version, store_revision FROM store_metadata').get()).toEqual({
      schema_version: 7,
      store_revision: 0,
    });
  });

  it('upgrades a v2 store and replaces the unused backup table with verified inventory', () => {
    const db = openDatabase();
    const [initial, revision] = BUNDLED_MIGRATIONS;
    db.exec(initial.sql);
    db.exec(revision.sql);
    for (const migration of [initial, revision]) {
      db.prepare(
        `INSERT INTO store_migrations
          (sequence, id, checksum, store_schema_version, applied_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        migration.sequence,
        migration.id,
        migration.checksum,
        migration.storeSchemaVersion,
        '2026-07-11T12:00:00.000Z',
      );
    }
    db.exec('PRAGMA user_version = 2');

    expect(migrateProjectDatabase(db, '2026-07-11T13:00:00.000Z')).toEqual({
      previousVersion: 2,
      currentVersion: 7,
      appliedMigrationIds: [
        '0003-verified-backup-inventory',
        '0004-agent-history',
        '0005-revision-proposals',
        '0006-proposal-decisions',
        '0007-version-decisions',
      ],
    });
    expect(
      db
        .prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid')
        .all('backup_snapshots')
        .map((row) => row.name),
    ).toEqual([
      'id',
      'project_id',
      'backup_sequence',
      'schema_version',
      'store_revision',
      'byte_size',
      'sha256',
      'created_at',
      'verified_at',
    ]);
  });

  it('upgrades a v3 store with strict agent history tables', () => {
    const db = openDatabase();
    const prior = BUNDLED_MIGRATIONS.slice(0, 3);
    for (const migration of prior) {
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
        '2026-07-11T12:00:00.000Z',
      );
    }
    db.exec('PRAGMA user_version = 3');
    const records = createCoreRecords();
    db.prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)').run(
      1,
      records.project.id,
      records.project.schemaVersion,
      JSON.stringify(records.project),
      records.project.createdAt,
      records.project.updatedAt,
    );
    db.prepare(
      `INSERT INTO store_metadata
        (slot, format, schema_version, project_id, created_at, store_revision)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(1, 'writersblock-project-store', 3, records.project.id, records.project.createdAt, 0);

    expect(migrateProjectDatabase(db, '2026-07-11T13:00:00.000Z')).toEqual({
      previousVersion: 3,
      currentVersion: 7,
      appliedMigrationIds: [
        '0004-agent-history',
        '0005-revision-proposals',
        '0006-proposal-decisions',
        '0007-version-decisions',
      ],
    });
    expect(db.prepare('SELECT schema_version FROM store_metadata').get()).toEqual({
      schema_version: 7,
    });
    expect(schemaNames(db)).toEqual(
      expect.arrayContaining(['agent_runs', 'conversations', 'messages']),
    );
  });

  it('accepts only strict verified backup inventory records', () => {
    const db = openDatabase();
    migrateProjectDatabase(db);
    const records = createCoreRecords();
    insertCoreRecords(db, records);
    const validId = '0123456789abcdef0123456789abcdef';
    const validSha256 = 'a'.repeat(64);
    const values = [
      validId,
      records.project.id,
      1,
      3,
      0,
      4096,
      validSha256,
      records.project.createdAt,
      records.project.createdAt,
    ] as const;
    const insert = db.prepare('INSERT INTO backup_snapshots VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    insert.run(...values);
    expect(db.prepare('SELECT * FROM backup_snapshots').get()).toEqual({
      id: validId,
      project_id: records.project.id,
      backup_sequence: 1,
      schema_version: 3,
      store_revision: 0,
      byte_size: 4096,
      sha256: validSha256,
      created_at: records.project.createdAt,
      verified_at: records.project.createdAt,
    });

    for (const invalid of [
      ['ABCDEF0123456789abcdef0123456789', records.project.id, 1, 3, 0, 1, validSha256],
      [validId.slice(1), records.project.id, 1, 3, 0, 1, validSha256],
      [validId, records.project.id, 1.5, 3, 0, 1, validSha256],
      [validId, records.project.id, 1, 0, 0, 1, validSha256],
      [validId, records.project.id, 1, 3, -1, 1, validSha256],
      [validId, records.project.id, 1, 3, 0, 0, validSha256],
      [validId, records.project.id, 1, 3, 0, 1, validSha256.toUpperCase()],
    ] as const) {
      db.prepare('DELETE FROM backup_snapshots').run();
      expect(() =>
        insert.run(...invalid, records.project.createdAt, records.project.createdAt),
      ).toThrow();
    }
  });

  it('supports a deferred artifact and first-version insert transaction', () => {
    const db = openDatabase();
    migrateProjectDatabase(db);
    const records = createCoreRecords();
    insertCoreRecords(db, records);

    const projectJson = String(db.prepare('SELECT record_json FROM projects').get()?.record_json);
    const artifactJson = String(db.prepare('SELECT record_json FROM artifacts').get()?.record_json);
    const versionJson = String(
      db.prepare('SELECT record_json FROM artifact_versions').get()?.record_json,
    );
    expect(ProjectSchema.parse(JSON.parse(projectJson))).toEqual(records.project);
    expect(ArtifactSchema.parse(JSON.parse(artifactJson))).toEqual(records.artifact);
    expect(ArtifactVersionSchema.parse(JSON.parse(versionJson))).toEqual(records.version);
    expect(JSON.parse(projectJson)).toHaveProperty('futureProjectField', 'preserved');
    expect(JSON.parse(versionJson)).toHaveProperty('futureVersionField', 'preserved');
  });

  it('constrains one projected file-availability state to an owning artifact', () => {
    const db = openDatabase();
    migrateProjectDatabase(db);
    const records = createCoreRecords();
    insertCoreRecords(db, records);

    db.prepare(
      `INSERT INTO artifact_file_states (artifact_id, project_id, status, changed_at)
       VALUES (?, ?, ?, ?)`,
    ).run(records.artifact.id, records.project.id, 'present', records.version.createdAt);
    expect(db.prepare('SELECT * FROM artifact_file_states').get()).toEqual({
      artifact_id: records.artifact.id,
      project_id: records.project.id,
      status: 'present',
      changed_at: records.version.createdAt,
    });
    expect(() =>
      db
        .prepare(
          `INSERT INTO artifact_file_states (artifact_id, project_id, status, changed_at)
         VALUES (?, ?, ?, ?)`,
        )
        .run(records.artifact.id, records.project.id, 'missing', records.version.createdAt),
    ).toThrow();
    expect(() =>
      db
        .prepare(
          `INSERT INTO artifact_file_states (artifact_id, project_id, status, changed_at)
         VALUES (?, ?, ?, ?)`,
        )
        .run(createArtifactId(), records.project.id, 'present', records.version.createdAt),
    ).toThrow();
    db.prepare('DELETE FROM artifact_file_states').run();
    expect(() =>
      db
        .prepare(
          `INSERT INTO artifact_file_states (artifact_id, project_id, status, changed_at)
         VALUES (?, ?, ?, ?)`,
        )
        .run(records.artifact.id, records.project.id, 'unknown', records.version.createdAt),
    ).toThrow();
  });

  it('rejects projection drift, unsafe SQL paths, and contradictory recovery intents', () => {
    const projectionDb = openDatabase();
    migrateProjectDatabase(projectionDb);
    const records = createCoreRecords();
    expect(() =>
      projectionDb
        .prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          1,
          records.project.id,
          1,
          JSON.stringify(records.project),
          records.project.createdAt,
          '2026-07-11T13:00:00.000Z',
        ),
    ).toThrow();

    const db = openDatabase();
    migrateProjectDatabase(db);
    insertCoreRecords(db, records);

    const unsafeArtifact = {
      ...records.artifact,
      id: createArtifactId(),
      relativePath: 'C:/bad.md',
    };
    expect(() =>
      db
        .prepare('INSERT INTO artifacts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(
          unsafeArtifact.id,
          unsafeArtifact.projectId,
          1,
          unsafeArtifact.artifactType.key,
          unsafeArtifact.relativePath,
          'c:/bad.md',
          createArtifactVersionId(),
          unsafeArtifact.canonicalStatus,
          unsafeArtifact.lifecycleStatus,
          JSON.stringify(unsafeArtifact),
          unsafeArtifact.createdAt,
          unsafeArtifact.updatedAt,
        ),
    ).toThrow();

    const duplicateArtifact = ArtifactSchema.parse({
      ...records.artifact,
      id: createArtifactId(),
      currentVersionId: createArtifactVersionId(),
    });
    expect(() =>
      db
        .prepare('INSERT INTO artifacts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(
          duplicateArtifact.id,
          duplicateArtifact.projectId,
          1,
          duplicateArtifact.artifactType.key,
          duplicateArtifact.relativePath,
          projectRelativeMarkdownPathKey(duplicateArtifact.relativePath),
          duplicateArtifact.currentVersionId,
          duplicateArtifact.canonicalStatus,
          duplicateArtifact.lifecycleStatus,
          JSON.stringify(duplicateArtifact),
          duplicateArtifact.createdAt,
          duplicateArtifact.updatedAt,
        ),
    ).toThrow();

    const duplicateOrdinalContent = 'Alternative opening';
    const duplicateOrdinal = ArtifactVersionSchema.parse({
      ...records.version,
      id: createArtifactVersionId(),
      parentVersionId: records.version.id,
      content: duplicateOrdinalContent,
      contentHash: hashContent(duplicateOrdinalContent),
    });
    expect(() =>
      db
        .prepare('INSERT INTO artifact_versions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(
          duplicateOrdinal.id,
          duplicateOrdinal.projectId,
          duplicateOrdinal.artifactId,
          1,
          duplicateOrdinal.ordinal,
          duplicateOrdinal.parentVersionId,
          duplicateOrdinal.contentHash,
          duplicateOrdinal.origin.type,
          JSON.stringify(duplicateOrdinal),
          duplicateOrdinal.createdAt,
        ),
    ).toThrow();

    const nextContent = 'Revised opening line';
    const nextVersion = ArtifactVersionSchema.parse({
      ...records.version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: records.version.id,
      content: nextContent,
      contentHash: hashContent(nextContent),
      artifactId: createArtifactId(),
    });
    const unsupportedOperationVersion = ArtifactVersionSchema.parse({
      ...records.version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: records.version.id,
      content: nextContent,
      contentHash: hashContent(nextContent),
    });
    const unsupportedOperationArtifact = ArtifactSchema.parse({
      ...records.artifact,
      currentVersionId: unsupportedOperationVersion.id,
    });
    expect(() =>
      db
        .prepare(`INSERT INTO write_intents VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          'intent-1',
          1,
          records.project.id,
          records.artifact.id,
          'commit-version',
          records.version.id,
          nextVersion.id,
          records.artifact.relativePath,
          projectRelativeMarkdownPathKey(records.artifact.relativePath),
          '.writersblock/staging/intent-1.md',
          nextVersion.contentHash,
          JSON.stringify(records.artifact),
          JSON.stringify(nextVersion),
          'staged',
          records.version.createdAt,
        ),
    ).toThrow();

    expect(() =>
      db
        .prepare(`INSERT INTO write_intents VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          'intent-2',
          1,
          records.project.id,
          records.artifact.id,
          'move-artifact',
          records.version.id,
          unsupportedOperationVersion.id,
          records.artifact.relativePath,
          projectRelativeMarkdownPathKey(records.artifact.relativePath),
          '.writersblock/staging/intent-2.md',
          unsupportedOperationVersion.contentHash,
          JSON.stringify(unsupportedOperationArtifact),
          JSON.stringify(unsupportedOperationVersion),
          'staged',
          records.version.createdAt,
        ),
    ).toThrow();
  });

  it('rejects a newer database before changing its schema', () => {
    const db = openDatabase();
    db.exec('CREATE TABLE sentinel (value TEXT); PRAGMA user_version = 8;');
    const before = schemaNames(db);
    expect(() => migrateProjectDatabase(db)).toThrowError(
      expect.objectContaining<Partial<DatabaseMigrationError>>({ code: 'database-version-newer' }),
    );
    expect(pragma(db, 'user_version')).toBe(8);
    expect(schemaNames(db)).toEqual(before);
  });

  it('rejects unrecognized and checksum-drifted databases without migration', () => {
    const unrecognized = openDatabase();
    unrecognized.exec('CREATE TABLE sentinel (value TEXT)');
    expect(() => migrateProjectDatabase(unrecognized)).toThrowError(
      expect.objectContaining<Partial<DatabaseMigrationError>>({ code: 'database-invalid' }),
    );
    expect(schemaNames(unrecognized)).toEqual(['sentinel']);

    const drifted = openDatabase();
    migrateProjectDatabase(drifted);
    drifted.prepare('UPDATE store_migrations SET checksum = ?').run(`sha256:${'0'.repeat(64)}`);
    expect(() => migrateProjectDatabase(drifted)).toThrowError(
      expect.objectContaining<Partial<DatabaseMigrationError>>({ code: 'database-invalid' }),
    );
    expect(pragma(drifted, 'user_version')).toBe(7);
  });
});
