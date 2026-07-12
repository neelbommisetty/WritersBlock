import { isDeepStrictEqual } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';

import {
  ArtifactIdSchema,
  ArtifactSchema,
  ArtifactVersionSchema,
  hashContent,
  ProjectSchema,
  projectRelativeMarkdownPathKey,
  TimestampSchema,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactVersion,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import { ProjectBackupIdSchema, type ArtifactFileAvailability } from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import { loadAgentRuns, loadConversations, loadMessages } from './agent-history.js';
import { loadRevisionProposals } from './revision-proposals.js';
import { loadDecisions } from './decisions.js';
import { parseProposalDecisionWrite, parseVersionDecisionWrite } from './writes.js';
import { CURRENT_DATABASE_VERSION, type ProjectManifest } from '../manifest.js';
import { WRITERSBLOCK_APPLICATION_ID } from '../migrations/apply.js';
import { BUNDLED_MIGRATIONS, GENERATED_DATABASE_VERSION } from '../migrations/generated.js';

const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;
const SQLITE_READONLY = 8;
const SQLITE_IOERR = 10;
const SQLITE_CORRUPT = 11;
const SQLITE_FULL = 13;
const SQLITE_CANTOPEN = 14;
const SQLITE_NOTADB = 26;
const SQLITE_PRIMARY_RESULT_MASK = 0xff;

export type SqliteFailureClassification = 'corrupt' | 'io' | 'locked' | 'unknown';

export interface VerifiedProjectDatabase {
  readonly graph: WritingProjectGraph;
  readonly fileStates: readonly ArtifactFileAvailability[];
  readonly storeRevision: number;
  readonly writeIntentCount: 0 | 1;
}

interface SqliteErrorLike {
  readonly errcode?: unknown;
}

interface Row {
  readonly [column: string]: unknown;
}

/** Classifies SQLite primary and extended result codes without inspecting error text. */
export function classifySqliteFailure(error: unknown): SqliteFailureClassification {
  if (typeof error !== 'object' || error === null) return 'unknown';
  const errcode = (error as SqliteErrorLike).errcode;
  if (typeof errcode !== 'number' || !Number.isInteger(errcode)) return 'unknown';
  const primary = errcode & SQLITE_PRIMARY_RESULT_MASK;
  if (primary === SQLITE_BUSY || primary === SQLITE_LOCKED) return 'locked';
  if (primary === SQLITE_CORRUPT || primary === SQLITE_NOTADB) return 'corrupt';
  if (
    primary === SQLITE_READONLY ||
    primary === SQLITE_IOERR ||
    primary === SQLITE_FULL ||
    primary === SQLITE_CANTOPEN
  ) {
    return 'io';
  }
  return 'unknown';
}

function invalid(): never {
  throw new ProjectStoreError('store-invalid');
}

function corrupt(): never {
  throw new ProjectStoreError('store-corrupt');
}

function parseJson<T>(value: unknown, parse: (input: unknown) => T): T {
  if (typeof value !== 'string') return invalid();
  try {
    return parse(JSON.parse(value));
  } catch {
    return invalid();
  }
}

function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return invalid();
  return value;
}

function rows(db: DatabaseSync, sql: string): Row[] {
  return db.prepare(sql).all() as Row[];
}

function singleton(db: DatabaseSync, sql: string): Row {
  const result = rows(db, sql);
  if (result.length !== 1) return invalid();
  return result[0];
}

function pragmaInteger(db: DatabaseSync, pragma: 'application_id' | 'user_version'): number {
  const row = singleton(db, `PRAGMA ${pragma}`);
  return integer(Object.values(row)[0]);
}

function verifyIntegrity(db: DatabaseSync): void {
  const quickCheck = rows(db, 'PRAGMA quick_check');
  if (
    quickCheck.length !== 1 ||
    Object.values(quickCheck[0]).length !== 1 ||
    Object.values(quickCheck[0])[0] !== 'ok'
  ) {
    corrupt();
  }
  if (rows(db, 'PRAGMA foreign_key_check').length !== 0) corrupt();
}

function verifyMigrationLedger(db: DatabaseSync, databaseVersion: number): void {
  if (GENERATED_DATABASE_VERSION !== CURRENT_DATABASE_VERSION) invalid();
  const expected = BUNDLED_MIGRATIONS.filter(
    (migration) => migration.storeSchemaVersion <= databaseVersion,
  );
  const actual = rows(
    db,
    `SELECT sequence, id, checksum, store_schema_version, applied_at
     FROM store_migrations ORDER BY sequence`,
  );
  if (actual.length !== expected.length) invalid();
  expected.forEach((migration, index) => {
    const row = actual[index];
    if (
      row.sequence !== migration.sequence ||
      row.id !== migration.id ||
      row.checksum !== migration.checksum ||
      row.store_schema_version !== migration.storeSchemaVersion
    ) {
      invalid();
    }
    TimestampSchema.parse(row.applied_at);
  });
}

function verifyProjectRow(db: DatabaseSync, manifest: ProjectManifest) {
  const row = singleton(
    db,
    `SELECT slot, id, schema_version, record_json, created_at, updated_at FROM projects`,
  );
  const project = parseJson(row.record_json, (input) => ProjectSchema.parse(input));
  if (
    row.slot !== 1 ||
    row.id !== project.id ||
    row.schema_version !== project.schemaVersion ||
    row.created_at !== project.createdAt ||
    row.updated_at !== project.updatedAt ||
    !isDeepStrictEqual(project, manifest.project)
  ) {
    invalid();
  }
  return project;
}

function verifyMetadata(
  db: DatabaseSync,
  manifest: ProjectManifest,
  databaseVersion: number,
): number {
  const revisionColumn = databaseVersion >= 2 ? ', store_revision' : '';
  const row = singleton(
    db,
    `SELECT slot, format, schema_version, project_id, created_at${revisionColumn}
     FROM store_metadata`,
  );
  const storeRevision = databaseVersion >= 2 ? integer(row.store_revision) : 0;
  if (
    row.slot !== 1 ||
    row.format !== 'writersblock-project-store' ||
    row.schema_version !== databaseVersion ||
    row.project_id !== manifest.project.id ||
    row.created_at !== manifest.project.createdAt ||
    storeRevision < 0
  ) {
    invalid();
  }
  return storeRevision;
}

function verifyBackupInventory(db: DatabaseSync, projectId: string, databaseVersion: number): void {
  if (databaseVersion < 3) return;
  const inventory = rows(
    db,
    `SELECT id, project_id, backup_sequence, schema_version, store_revision, byte_size, sha256,
            created_at, verified_at
     FROM backup_snapshots ORDER BY created_at, id`,
  );
  inventory.forEach((row) => {
    const createdAt = TimestampSchema.parse(row.created_at);
    const verifiedAt = TimestampSchema.parse(row.verified_at);
    if (
      ProjectBackupIdSchema.safeParse(row.id).success === false ||
      row.project_id !== projectId ||
      typeof row.backup_sequence !== 'number' ||
      !Number.isSafeInteger(row.backup_sequence) ||
      integer(row.schema_version) <= 0 ||
      integer(row.schema_version) > CURRENT_DATABASE_VERSION ||
      integer(row.store_revision) < 0 ||
      integer(row.byte_size) <= 0 ||
      typeof row.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/u.test(row.sha256) ||
      Date.parse(verifiedAt) < Date.parse(createdAt)
    ) {
      invalid();
    }
  });
}

function verifyArtifacts(db: DatabaseSync): Artifact[] {
  return rows(
    db,
    `SELECT id, project_id, schema_version, artifact_type_key, relative_path,
            relative_path_key, current_version_id, canonical_status, lifecycle_status,
            record_json, created_at, updated_at
     FROM artifacts ORDER BY id`,
  ).map((row) => {
    const artifact = parseJson(row.record_json, (input) => ArtifactSchema.parse(input));
    if (
      row.id !== artifact.id ||
      row.project_id !== artifact.projectId ||
      row.schema_version !== artifact.schemaVersion ||
      row.artifact_type_key !== artifact.artifactType.key ||
      row.relative_path !== artifact.relativePath ||
      row.relative_path_key !== projectRelativeMarkdownPathKey(artifact.relativePath) ||
      row.current_version_id !== artifact.currentVersionId ||
      row.canonical_status !== artifact.canonicalStatus ||
      row.lifecycle_status !== artifact.lifecycleStatus ||
      row.created_at !== artifact.createdAt ||
      row.updated_at !== artifact.updatedAt
    ) {
      invalid();
    }
    return artifact;
  });
}

function verifyArtifactVersions(db: DatabaseSync): ArtifactVersion[] {
  return rows(
    db,
    `SELECT id, project_id, artifact_id, schema_version, ordinal, parent_version_id,
            content_hash, origin_type, record_json, created_at
     FROM artifact_versions ORDER BY artifact_id, ordinal`,
  ).map((row) => {
    const version = parseJson(row.record_json, (input) => ArtifactVersionSchema.parse(input));
    if (
      row.id !== version.id ||
      row.project_id !== version.projectId ||
      row.artifact_id !== version.artifactId ||
      row.schema_version !== version.schemaVersion ||
      row.ordinal !== version.ordinal ||
      row.parent_version_id !== version.parentVersionId ||
      row.content_hash !== version.contentHash ||
      row.origin_type !== version.origin.type ||
      row.created_at !== version.createdAt ||
      hashContent(version.content) !== version.contentHash
    ) {
      invalid();
    }
    return version;
  });
}

function verifyFileStates(
  db: DatabaseSync,
  artifacts: readonly Artifact[],
): ArtifactFileAvailability[] {
  const states = rows(
    db,
    `SELECT artifact_id, project_id, status, changed_at
     FROM artifact_file_states ORDER BY artifact_id`,
  ).map((row) => {
    const artifact = artifacts.find((candidate) => candidate.id === row.artifact_id);
    if (
      artifact === undefined ||
      row.project_id !== artifact.projectId ||
      (row.status !== 'missing' && row.status !== 'present')
    ) {
      return invalid();
    }
    const status: ArtifactFileAvailability['status'] = row.status;
    const changedAt = TimestampSchema.parse(row.changed_at);
    if (Date.parse(changedAt) < Date.parse(artifact.createdAt)) invalid();
    return {
      artifactId: ArtifactIdSchema.parse(row.artifact_id),
      status,
      changedAt,
    };
  });
  if (
    states.length !== artifacts.length ||
    artifacts.some((artifact) => !states.some((state) => state.artifactId === artifact.id))
  ) {
    invalid();
  }
  return states;
}

function verifySearchIndex(
  db: DatabaseSync,
  artifacts: readonly Artifact[],
  versions: readonly ArtifactVersion[],
): void {
  const indexed = rows(
    db,
    'SELECT artifact_id, title, content FROM artifact_search ORDER BY artifact_id',
  );
  if (indexed.length !== artifacts.length) invalid();
  artifacts.forEach((artifact, index) => {
    const currentVersion = versions.find((version) => version.id === artifact.currentVersionId);
    const row = indexed[index];
    if (
      currentVersion === undefined ||
      row?.artifact_id !== artifact.id ||
      row.title !== artifact.title ||
      row.content !== currentVersion.content
    ) {
      invalid();
    }
  });
}

function stableArtifactMatches(current: Artifact, next: Artifact): boolean {
  const stableEntries = (artifact: Artifact) =>
    Object.fromEntries(
      Object.entries(artifact).filter(([key]) => key !== 'currentVersionId' && key !== 'updatedAt'),
    );
  const currentStable = stableEntries(current);
  const nextStable = stableEntries(next);
  return isDeepStrictEqual(currentStable, nextStable);
}

function verifyWriteIntent(db: DatabaseSync, graph: WritingProjectGraph): 0 | 1 {
  const { artifacts, artifactVersions: versions } = graph;
  const intents = rows(db, 'SELECT * FROM write_intents ORDER BY write_slot');
  if (intents.length > 1) invalid();
  const row = intents[0];
  if (row === undefined) return 0;

  const artifact = parseJson(row.next_artifact_json, (input) => ArtifactSchema.parse(input));
  const version = parseJson(row.next_version_json, (input) => ArtifactVersionSchema.parse(input));
  const currentArtifact = artifacts.find((candidate) => candidate.id === artifact.id);
  const baseVersion = versions.find((candidate) => candidate.id === row.base_version_id);
  const operation = row.operation;
  let proposalDecision: ReturnType<typeof parseProposalDecisionWrite> | undefined;
  try {
    const serializedProposalDecision = row.proposal_decision_json;
    if (
      serializedProposalDecision !== null &&
      serializedProposalDecision !== undefined &&
      typeof serializedProposalDecision !== 'string'
    ) {
      invalid();
    }
    proposalDecision =
      serializedProposalDecision === null || serializedProposalDecision === undefined
        ? undefined
        : parseProposalDecisionWrite(JSON.parse(serializedProposalDecision));
  } catch {
    invalid();
  }
  let versionDecision: ReturnType<typeof parseVersionDecisionWrite> | undefined;
  try {
    const serializedVersionDecision = row.version_decision_json;
    if (
      serializedVersionDecision !== null &&
      serializedVersionDecision !== undefined &&
      typeof serializedVersionDecision !== 'string'
    ) {
      invalid();
    }
    versionDecision =
      serializedVersionDecision === null || serializedVersionDecision === undefined
        ? undefined
        : parseVersionDecisionWrite(JSON.parse(serializedVersionDecision));
  } catch {
    invalid();
  }

  if (
    row.write_slot !== 1 ||
    row.id !== `write-${version.id}` ||
    row.project_id !== artifact.projectId ||
    row.artifact_id !== artifact.id ||
    row.next_version_id !== version.id ||
    row.target_relative_path !== artifact.relativePath ||
    row.target_relative_path_key !== projectRelativeMarkdownPathKey(artifact.relativePath) ||
    row.staged_relative_path !== `.writersblock/staging/${version.id}.tmp` ||
    row.expected_content_hash !== version.contentHash ||
    (row.state !== 'staged' && row.state !== 'promoted') ||
    hashContent(version.content) !== version.contentHash ||
    version.projectId !== artifact.projectId ||
    version.artifactId !== artifact.id ||
    version.id !== artifact.currentVersionId ||
    row.created_at !== version.createdAt ||
    artifact.updatedAt !== version.createdAt ||
    artifacts.some(
      (candidate) =>
        candidate.id !== artifact.id &&
        projectRelativeMarkdownPathKey(candidate.relativePath) ===
          projectRelativeMarkdownPathKey(artifact.relativePath),
    )
  ) {
    invalid();
  }
  TimestampSchema.parse(row.created_at);

  if (operation === 'create-artifact') {
    if (
      row.base_version_id !== null ||
      version.parentVersionId !== null ||
      version.ordinal !== 1 ||
      currentArtifact !== undefined
    ) {
      invalid();
    }
  } else if (operation === 'commit-version') {
    if (
      typeof row.base_version_id !== 'string' ||
      currentArtifact === undefined ||
      baseVersion === undefined ||
      currentArtifact.currentVersionId !== baseVersion.id ||
      version.parentVersionId !== baseVersion.id ||
      version.ordinal !== baseVersion.ordinal + 1 ||
      !stableArtifactMatches(currentArtifact, artifact)
    ) {
      invalid();
    }
  } else {
    invalid();
  }

  const prospectiveGraph: WritingProjectGraph = {
    ...graph,
    artifacts:
      operation === 'create-artifact'
        ? [...artifacts, artifact]
        : artifacts.map((candidate) => (candidate.id === artifact.id ? artifact : candidate)),
    artifactVersions: [...versions, version],
    revisionProposals:
      proposalDecision === undefined
        ? graph.revisionProposals
        : graph.revisionProposals.map((candidate) =>
            candidate.id === proposalDecision.beforeProposal.id
              ? proposalDecision.proposal
              : candidate,
          ),
    decisions: [
      ...graph.decisions,
      ...(proposalDecision === undefined ? [] : [proposalDecision.decision]),
      ...(versionDecision === undefined ? [] : [versionDecision]),
    ],
  };
  if (
    (version.origin.type === 'proposal-acceptance') !== (proposalDecision !== undefined) ||
    (proposalDecision !== undefined &&
      (!isDeepStrictEqual(
        graph.revisionProposals.find(
          (candidate) => candidate.id === proposalDecision.beforeProposal.id,
        ),
        proposalDecision.beforeProposal,
      ) ||
        proposalDecision.proposal.status !== 'accepted' ||
        proposalDecision.decision.status !== 'committed' ||
        proposalDecision.decision.resultVersionId !== version.id))
  ) {
    invalid();
  }
  if (
    (version.origin.type === 'restore') !== (versionDecision !== undefined) ||
    (versionDecision !== undefined &&
      (proposalDecision !== undefined ||
        versionDecision.status !== 'committed' ||
        versionDecision.decisionType !== 'restore-version' ||
        versionDecision.target.type !== 'artifact-version' ||
        versionDecision.target.artifactId !== version.artifactId ||
        version.origin.type !== 'restore' ||
        versionDecision.target.sourceVersionId !== version.origin.sourceVersionId ||
        versionDecision.id !== version.origin.decisionId ||
        versionDecision.resultVersionId !== version.id))
  ) {
    invalid();
  }
  if (!validateWritingProjectGraph(prospectiveGraph).valid) invalid();
  return 1;
}

function emptyGraph(
  project: WritingProjectGraph['project'],
  artifacts: Artifact[],
  versions: ArtifactVersion[],
  conversations: WritingProjectGraph['conversations'] = [],
  messages: WritingProjectGraph['messages'] = [],
  agentRuns: WritingProjectGraph['agentRuns'] = [],
  revisionProposals: WritingProjectGraph['revisionProposals'] = [],
  decisions: WritingProjectGraph['decisions'] = [],
): WritingProjectGraph {
  return {
    project,
    artifacts,
    artifactVersions: versions,
    artifactRelations: [],
    conversations,
    messages,
    agentRuns,
    toolActivities: [],
    revisionProposals,
    decisions,
    projectMemories: [],
    evaluations: [],
  };
}

/** Performs only read statements against an already-open project database. */
export function verifyProjectDatabaseReadOnly(
  db: DatabaseSync,
  manifest: ProjectManifest,
): VerifiedProjectDatabase {
  try {
    const databaseVersion = pragmaInteger(db, 'user_version');
    if (databaseVersion > CURRENT_DATABASE_VERSION) {
      throw new ProjectStoreError('store-version-newer');
    }
    if (
      databaseVersion <= 0 ||
      pragmaInteger(db, 'application_id') !== WRITERSBLOCK_APPLICATION_ID
    ) {
      invalid();
    }

    verifyIntegrity(db);
    verifyMigrationLedger(db, databaseVersion);
    const project = verifyProjectRow(db, manifest);
    const storeRevision = verifyMetadata(db, manifest, databaseVersion);
    verifyBackupInventory(db, project.id, databaseVersion);
    const artifacts = verifyArtifacts(db);
    const versions = verifyArtifactVersions(db);
    const fileStates = verifyFileStates(db, artifacts);
    const conversations = databaseVersion >= 4 ? loadConversations(db) : [];
    const messages = databaseVersion >= 4 ? loadMessages(db) : [];
    const agentRuns = databaseVersion >= 4 ? loadAgentRuns(db) : [];
    const revisionProposals = databaseVersion >= 5 ? loadRevisionProposals(db) : [];
    const decisions = databaseVersion >= 6 ? loadDecisions(db, databaseVersion) : [];
    const graph = emptyGraph(
      project,
      artifacts,
      versions,
      conversations,
      messages,
      agentRuns,
      revisionProposals,
      decisions,
    );
    if (!validateWritingProjectGraph(graph).valid) invalid();
    verifySearchIndex(db, artifacts, versions);
    const writeIntentCount = verifyWriteIntent(db, graph);
    return { graph, fileStates, storeRevision, writeIntentCount };
  } catch (error) {
    if (error instanceof ProjectStoreError) throw error;
    const classification = classifySqliteFailure(error);
    if (classification === 'locked') throw new ProjectStoreError('store-locked');
    if (classification === 'corrupt') throw new ProjectStoreError('store-corrupt');
    if (classification === 'io') throw new ProjectStoreError('store-io-failed');
    throw new ProjectStoreError('store-invalid');
  }
}
