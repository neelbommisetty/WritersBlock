import { isDeepStrictEqual } from 'node:util';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  AgentRunSchema,
  ArtifactSchema,
  ArtifactIdSchema,
  ArtifactVersionSchema,
  ArtifactVersionIdSchema,
  ConversationSchema,
  hashContent,
  MessageSchema,
  ProjectSchema,
  RevisionProposalSchema,
  RevisionProposalIdSchema,
  DecisionIdSchema,
  projectRelativeMarkdownPathKey,
  TimestampSchema,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactId,
  type ArtifactVersion,
  type ArtifactVersionId,
  type AgentRun,
  type Conversation,
  type Message,
  type Project,
  type RevisionProposal,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import type {
  ArtifactRepository,
  ArtifactSearchRepository,
  ArtifactFileAvailability,
  ArtifactFileAvailabilityRepository,
  CommitArtifactVersionCommand,
  CreateWritingProjectStoreInput,
  CreateArtifactCommand,
  OpenWritingProjectStoreInput,
  ProjectRepository,
  ProjectBackupSummary,
  RecordAgentExchangeCommand,
  AcceptRevisionProposalCommand,
  RejectRevisionProposalCommand,
  RestoreArtifactVersionCommand,
  ProjectStoreStartupStatus,
  ProjectReconciliationChange,
  ProjectReconciliationResult,
  WritingProjectStore,
} from './contracts.js';
import { ProjectStoreError } from './errors.js';
import { nodeProjectStoreDependencies } from './internal/node-adapters.js';
import type { ProjectFileSystem, ProjectStoreDependencies } from './internal/ports.js';
import type {
  ArtifactWritePhase,
  ProjectBackupDependencies,
  ProjectDatabaseFactory,
} from './internal/ports.js';
import { executeArtifactWrite } from './internal/writes.js';
import { searchProjectArtifacts } from './internal/artifact-search.js';
import {
  loadAgentRuns,
  loadConversations,
  loadMessages,
  recordAgentExchange,
} from './internal/agent-history.js';
import { loadRevisionProposals } from './internal/revision-proposals.js';
import { loadDecisions } from './internal/decisions.js';
import {
  commitProposalRejection,
  prepareProposalAcceptance,
} from './internal/proposal-decisions.js';
import { prepareVersionRestoration } from './internal/version-restoration.js';
import { recoverArtifactWrite } from './internal/recovery.js';
import { applyProjectFileReconciliation } from './internal/reconciliation-apply.js';
import { planProjectFileReconciliation } from './internal/reconciliation.js';
import { readStoreRevision } from './internal/store-metadata.js';
import { createProjectBackup } from './internal/backups.js';
import { inspectBackupCandidates } from './internal/backup-candidates.js';
import {
  hasPendingProjectBackupRestore,
  restoreProjectBackup,
  type ProjectBackupRestoreResult,
} from './internal/backup-restore.js';
import {
  configureConnectionSafety,
  configureDatabaseDurability,
  configureReadOnlyConnection,
} from './internal/database-connections.js';
import {
  classifySqliteFailure,
  verifyProjectDatabaseReadOnly,
  type VerifiedProjectDatabase,
} from './internal/database-verification.js';
import {
  CURRENT_DATABASE_VERSION,
  createProjectManifest,
  parseProjectManifestJson,
  ProjectManifestError,
  PROJECT_MANIFEST_FILENAME,
  PROJECT_STORE_RELATIVE_PATH,
  type ProjectManifest,
} from './manifest.js';
import { DatabaseMigrationError, migrateProjectDatabase } from './migrations/apply.js';

export interface ProjectStoreRuntime {
  create(input: CreateWritingProjectStoreInput): WritingProjectStore;
  open(input: OpenWritingProjectStoreInput): WritingProjectStore;
}

interface ProjectPaths {
  readonly root: string;
  readonly manifest: string;
  readonly manifestTemporary: string;
  readonly hidden: string;
  readonly database: string;
  readonly staging: string;
  readonly backups: string;
}

function projectPaths(projectDirectory: string): ProjectPaths {
  if (!isAbsolute(projectDirectory)) throw new ProjectStoreError('project-path-invalid');
  const root = resolve(projectDirectory);
  const hidden = join(root, '.writersblock');
  return {
    root,
    manifest: join(root, PROJECT_MANIFEST_FILENAME),
    manifestTemporary: join(hidden, 'writersblock.json.tmp'),
    hidden,
    database: join(root, PROJECT_STORE_RELATIVE_PATH),
    staging: join(hidden, 'staging'),
    backups: join(hidden, 'backups'),
  };
}

function verifyOwnedProjectPaths(paths: ProjectPaths, fileSystem: ProjectFileSystem): void {
  const required = [
    [paths.root, 'directory'],
    [paths.hidden, 'directory'],
    [paths.staging, 'directory'],
    [paths.backups, 'directory'],
    [paths.manifest, 'file'],
    [paths.database, 'file'],
  ] as const;
  for (const [path, expected] of required) {
    const kind = fileSystem.entryKind(path);
    if (kind === 'missing') throw new ProjectStoreError('project-not-found');
    if (kind !== expected) throw new ProjectStoreError('store-invalid');
    if (expected === 'file' && path === paths.database) {
      if (fileSystem.ownedFileIdentity(path) === undefined) {
        throw new ProjectStoreError('store-invalid');
      }
    }
  }
  for (const companion of [`${paths.database}-wal`, `${paths.database}-shm`]) {
    const kind = fileSystem.entryKind(companion);
    if (kind !== 'missing' && kind !== 'file') throw new ProjectStoreError('store-invalid');
    if (kind === 'file' && fileSystem.ownedFileIdentity(companion) === undefined) {
      throw new ProjectStoreError('store-invalid');
    }
  }
}

function verifyOwnedProjectScaffoldPaths(paths: ProjectPaths, fileSystem: ProjectFileSystem): void {
  const required = [
    [paths.root, 'directory'],
    [paths.hidden, 'directory'],
    [paths.staging, 'directory'],
    [paths.backups, 'directory'],
    [paths.manifest, 'file'],
  ] as const;
  for (const [path, expected] of required) {
    const kind = fileSystem.entryKind(path);
    if (kind === 'missing') throw new ProjectStoreError('project-not-found');
    if (kind !== expected) throw new ProjectStoreError('store-invalid');
  }
}

function verifyMissingPrimaryRecoveryFamily(
  paths: ProjectPaths,
  fileSystem: ProjectFileSystem,
): void {
  if (fileSystem.observeOwnedFile(paths.database).status !== 'missing') {
    throw new ProjectStoreError('store-invalid');
  }
  for (const companion of [`${paths.database}-wal`, `${paths.database}-shm`]) {
    const observation = fileSystem.observeOwnedFile(companion);
    if (observation.status !== 'missing' && observation.status !== 'owned') {
      throw new ProjectStoreError('store-invalid');
    }
  }
}

function readJsonRecord<T>(value: unknown, parse: (input: unknown) => T): T {
  if (typeof value !== 'string') throw new ProjectStoreError('store-invalid');
  try {
    return parse(JSON.parse(value));
  } catch {
    throw new ProjectStoreError('store-invalid');
  }
}

function loadProject(db: DatabaseSync): Project {
  const row = db.prepare('SELECT record_json FROM projects WHERE slot = 1').get();
  return readJsonRecord(row?.record_json, (input) => ProjectSchema.parse(input));
}

function loadArtifacts(db: DatabaseSync): Artifact[] {
  return db
    .prepare('SELECT relative_path_key, record_json FROM artifacts ORDER BY id')
    .all()
    .map((row) => {
      const artifact = readJsonRecord(row.record_json, (input) => ArtifactSchema.parse(input));
      if (row.relative_path_key !== projectRelativeMarkdownPathKey(artifact.relativePath)) {
        throw new ProjectStoreError('store-invalid');
      }
      return artifact;
    });
}

function loadArtifactVersions(db: DatabaseSync): ArtifactVersion[] {
  return db
    .prepare('SELECT record_json FROM artifact_versions ORDER BY artifact_id, ordinal')
    .all()
    .map((row) => {
      const version = readJsonRecord(row.record_json, (input) =>
        ArtifactVersionSchema.parse(input),
      );
      if (hashContent(version.content) !== version.contentHash) {
        throw new ProjectStoreError('store-invalid');
      }
      return version;
    });
}

function loadArtifactFileAvailabilities(db: DatabaseSync): ArtifactFileAvailability[] {
  return db
    .prepare(
      `SELECT states.artifact_id, states.status, states.changed_at,
              artifacts.created_at AS artifact_created_at
       FROM artifact_file_states AS states
       JOIN artifacts
         ON artifacts.id = states.artifact_id
        AND artifacts.project_id = states.project_id
       ORDER BY states.artifact_id`,
    )
    .all()
    .map((row) => {
      if (row.status !== 'missing' && row.status !== 'present') {
        throw new ProjectStoreError('store-invalid');
      }
      const changedAt = TimestampSchema.parse(row.changed_at);
      const artifactCreatedAt = TimestampSchema.parse(row.artifact_created_at);
      if (Date.parse(changedAt) < Date.parse(artifactCreatedAt)) {
        throw new ProjectStoreError('store-invalid');
      }
      return {
        artifactId: ArtifactIdSchema.parse(row.artifact_id),
        status: row.status,
        changedAt,
      };
    });
}

function runWalCheckpoint(database: DatabaseSync, mode: 'PASSIVE' | 'TRUNCATE'): void {
  const row = database.prepare(`PRAGMA wal_checkpoint(${mode})`).get();
  for (const key of ['busy', 'log', 'checkpointed'] as const) {
    const value = row?.[key];
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new ProjectStoreError('store-invalid');
    }
  }
  if (mode === 'TRUNCATE' && (row?.busy !== 0 || row.log !== 0 || row.checkpointed !== 0)) {
    throw new ProjectStoreError('store-locked');
  }
}

class SqliteProjectStore implements WritingProjectStore {
  #closed = false;
  #pendingWrites = 0;
  #recoveryRequired = false;
  #reconciliationRequired = false;
  #reconciliation: ProjectReconciliationResult = { status: 'clean', changes: [], issues: [] };
  #writeTail: Promise<void> = Promise.resolve();

  get reconciliation(): ProjectReconciliationResult {
    return this.#reconciliation;
  }

  get storeRevision(): number {
    this.assertOpen();
    return readStoreRevision(this.db);
  }

  readonly projects: ProjectRepository = {
    get: () => this.readGraph().project,
  };

  readonly artifacts: ArtifactRepository = {
    get: (id: ArtifactId) => this.readGraph().artifacts.find((artifact) => artifact.id === id),
    list: () => this.readGraph().artifacts,
    getVersion: (id: ArtifactVersionId) =>
      this.readGraph().artifactVersions.find((version) => version.id === id),
    listVersions: (artifactId: ArtifactId) =>
      this.readGraph().artifactVersions.filter((version) => version.artifactId === artifactId),
  };

  readonly artifactSearch: ArtifactSearchRepository = {
    search: (input) => {
      this.assertOpen();
      return searchProjectArtifacts(this.db, input);
    },
  };

  readonly artifactFiles: ArtifactFileAvailabilityRepository = {
    get: (artifactId: ArtifactId) =>
      this.readArtifactFileAvailabilities().find((state) => state.artifactId === artifactId),
    list: () => this.readArtifactFileAvailabilities(),
  };

  constructor(
    readonly manifest: ProjectManifest,
    readonly startup: ProjectStoreStartupStatus,
    private readonly db: DatabaseSync,
    private readonly fileSystem: ProjectFileSystem,
    private readonly paths: ProjectPaths,
    private readonly databases: ProjectDatabaseFactory,
    private readonly backupDependencies: ProjectBackupDependencies,
    private readonly completedWritePhase?: (phase: ArtifactWritePhase) => void,
  ) {}

  readGraph(): WritingProjectGraph {
    this.assertOpen();
    try {
      const project = loadProject(this.db);
      const artifacts = loadArtifacts(this.db);
      const fileStates = loadArtifactFileAvailabilities(this.db);
      if (
        fileStates.length !== artifacts.length ||
        artifacts.some((artifact) => !fileStates.some((state) => state.artifactId === artifact.id))
      ) {
        throw new ProjectStoreError('store-invalid');
      }
      const graph: WritingProjectGraph = {
        project,
        artifacts,
        artifactVersions: loadArtifactVersions(this.db),
        artifactRelations: [],
        conversations: loadConversations(this.db),
        messages: loadMessages(this.db),
        agentRuns: loadAgentRuns(this.db),
        toolActivities: [],
        revisionProposals: loadRevisionProposals(this.db),
        decisions: loadDecisions(this.db),
        projectMemories: [],
        evaluations: [],
      };
      if (!isDeepStrictEqual(project, this.manifest.project)) {
        throw new ProjectStoreError('store-invalid');
      }
      if (!validateWritingProjectGraph(graph).valid) {
        throw new ProjectStoreError('store-invalid');
      }
      return graph;
    } catch (error) {
      if (error instanceof ProjectStoreError) throw error;
      throw new ProjectStoreError('store-invalid');
    }
  }

  close(): void {
    if (this.#closed) return;
    if (this.#pendingWrites > 0) throw new ProjectStoreError('store-busy');
    try {
      runWalCheckpoint(this.db, 'TRUNCATE');
    } catch (error) {
      const classification = classifySqliteFailure(error);
      if (classification === 'locked') throw new ProjectStoreError('store-locked');
      if (error instanceof ProjectStoreError) throw error;
      throw new ProjectStoreError('store-io-failed');
    }
    try {
      this.db.close();
    } catch {
      throw new ProjectStoreError('store-io-failed');
    } finally {
      this.#closed = true;
    }
  }

  async createArtifact(command: CreateArtifactCommand): Promise<void> {
    this.assertWritable();
    const parsed = this.parseWriteRecords(command.artifact, command.initialVersion);
    await this.enqueueOperation(() => {
      executeArtifactWrite({
        operation: 'create-artifact',
        artifact: parsed.artifact,
        version: parsed.version,
        graph: this.readGraph(),
        database: this.db,
        fileSystem: this.fileSystem,
        projectRoot: this.paths.root,
        stagingDirectory: this.paths.staging,
        completedPhase: this.completedWritePhase,
      });
    });
  }

  async commitArtifactVersion(command: CommitArtifactVersionCommand): Promise<void> {
    this.assertWritable();
    const parsed = this.parseWriteRecords(command.artifact, command.version);
    await this.enqueueOperation(() => {
      executeArtifactWrite({
        operation: 'commit-version',
        artifact: parsed.artifact,
        version: parsed.version,
        graph: this.readGraph(),
        database: this.db,
        fileSystem: this.fileSystem,
        projectRoot: this.paths.root,
        stagingDirectory: this.paths.staging,
        completedPhase: this.completedWritePhase,
      });
    });
  }

  async recordAgentExchange(command: RecordAgentExchangeCommand): Promise<void> {
    this.assertWritable();
    const parsed = this.parseAgentExchange(command);
    await this.enqueueOperation(() => {
      recordAgentExchange(this.db, this.readGraph(), parsed);
    });
  }

  async acceptRevisionProposal(command: AcceptRevisionProposalCommand): Promise<void> {
    this.assertWritable();
    const parsed = this.parseAcceptRevisionProposal(command);
    await this.enqueueOperation(() => {
      const graph = this.readGraph();
      const prepared = prepareProposalAcceptance(graph, parsed);
      executeArtifactWrite({
        operation: 'commit-version',
        artifact: prepared.artifact,
        version: prepared.version,
        graph,
        database: this.db,
        fileSystem: this.fileSystem,
        projectRoot: this.paths.root,
        stagingDirectory: this.paths.staging,
        completedPhase: this.completedWritePhase,
        proposalDecision: {
          beforeProposal: prepared.beforeProposal,
          proposal: prepared.proposal,
          decision: prepared.decision,
        },
      });
    });
  }

  async rejectRevisionProposal(command: RejectRevisionProposalCommand): Promise<void> {
    this.assertWritable();
    const parsed = this.parseRejectRevisionProposal(command);
    await this.enqueueOperation(() => {
      commitProposalRejection(this.db, this.readGraph(), parsed);
    });
  }

  async restoreArtifactVersion(command: RestoreArtifactVersionCommand): Promise<void> {
    this.assertWritable();
    const parsed = this.parseRestoreArtifactVersion(command);
    await this.enqueueOperation(() => {
      const graph = this.readGraph();
      const prepared = prepareVersionRestoration(graph, parsed);
      executeArtifactWrite({
        operation: 'commit-version',
        artifact: prepared.artifact,
        version: prepared.version,
        graph,
        database: this.db,
        fileSystem: this.fileSystem,
        projectRoot: this.paths.root,
        stagingDirectory: this.paths.staging,
        completedPhase: this.completedWritePhase,
        versionDecision: prepared.decision,
      });
    });
  }

  async createBackup(): Promise<ProjectBackupSummary> {
    this.assertWritable();
    return await this.enqueueOperation(() =>
      createProjectBackup({
        database: this.db,
        databases: this.databases,
        fileSystem: this.fileSystem,
        manifest: this.manifest,
        backupDirectory: this.paths.backups,
        dependencies: this.backupDependencies,
      }),
    );
  }

  private enqueueOperation<T>(operation: () => T): Promise<T> {
    this.assertWritable();
    this.#pendingWrites += 1;
    const result = this.#writeTail.then(() => {
      this.assertWritable();
      return operation();
    });
    const guardedResult = result.catch((error: unknown) => {
      if (error instanceof ProjectStoreError && error.code === 'store-recovery-required') {
        this.#recoveryRequired = true;
      }
      throw error;
    });
    this.#writeTail = guardedResult.then(
      () => undefined,
      () => undefined,
    );
    return guardedResult.finally(() => {
      this.#pendingWrites -= 1;
    });
  }

  private parseWriteRecords(
    artifactInput: Artifact,
    versionInput: ArtifactVersion,
  ): { artifact: Artifact; version: ArtifactVersion } {
    try {
      return {
        artifact: ArtifactSchema.parse(artifactInput),
        version: ArtifactVersionSchema.parse(versionInput),
      };
    } catch {
      throw new ProjectStoreError('write-conflict');
    }
  }

  private parseAgentExchange(command: RecordAgentExchangeCommand): {
    conversation: Conversation;
    instructionMessage: Message;
    run: AgentRun;
    assistantMessage: Message;
    revisionProposal?: RevisionProposal;
  } {
    try {
      const parsed = {
        conversation: ConversationSchema.parse(command.conversation),
        instructionMessage: MessageSchema.parse(command.instructionMessage),
        run: AgentRunSchema.parse(command.run),
        assistantMessage: MessageSchema.parse(command.assistantMessage),
      };
      return command.revisionProposal === undefined
        ? parsed
        : {
            ...parsed,
            revisionProposal: RevisionProposalSchema.parse(command.revisionProposal),
          };
    } catch {
      throw new ProjectStoreError('write-conflict');
    }
  }

  private parseAcceptRevisionProposal(
    command: AcceptRevisionProposalCommand,
  ): AcceptRevisionProposalCommand {
    try {
      return {
        proposalId: RevisionProposalIdSchema.parse(command.proposalId),
        decisionId: DecisionIdSchema.parse(command.decisionId),
        resultVersionId: ArtifactVersionIdSchema.parse(command.resultVersionId),
        decidedAt: TimestampSchema.parse(command.decidedAt),
      };
    } catch {
      throw new ProjectStoreError('write-conflict');
    }
  }

  private parseRejectRevisionProposal(
    command: RejectRevisionProposalCommand,
  ): RejectRevisionProposalCommand {
    try {
      return {
        proposalId: RevisionProposalIdSchema.parse(command.proposalId),
        decisionId: DecisionIdSchema.parse(command.decisionId),
        reason: z.string().trim().min(1).max(4_000).nullable().parse(command.reason),
        decidedAt: TimestampSchema.parse(command.decidedAt),
      };
    } catch {
      throw new ProjectStoreError('write-conflict');
    }
  }

  private parseRestoreArtifactVersion(
    command: RestoreArtifactVersionCommand,
  ): RestoreArtifactVersionCommand {
    try {
      return {
        artifactId: ArtifactIdSchema.parse(command.artifactId),
        sourceVersionId: ArtifactVersionIdSchema.parse(command.sourceVersionId),
        expectedCurrentVersionId: ArtifactVersionIdSchema.parse(command.expectedCurrentVersionId),
        decisionId: DecisionIdSchema.parse(command.decisionId),
        resultVersionId: ArtifactVersionIdSchema.parse(command.resultVersionId),
        restoredAt: TimestampSchema.parse(command.restoredAt),
      };
    } catch {
      throw new ProjectStoreError('write-conflict');
    }
  }

  private readArtifactFileAvailabilities(): ArtifactFileAvailability[] {
    this.assertOpen();
    try {
      return loadArtifactFileAvailabilities(this.db);
    } catch (error) {
      if (error instanceof ProjectStoreError) throw error;
      throw new ProjectStoreError('store-invalid');
    }
  }

  private assertOpen(): void {
    if (this.#closed) throw new ProjectStoreError('store-closed');
    if (this.#recoveryRequired) throw new ProjectStoreError('store-recovery-required');
  }

  private assertWritable(): void {
    this.assertOpen();
    if (this.#reconciliationRequired) throw new ProjectStoreError('reconciliation-required');
  }

  setReconciliation(result: ProjectReconciliationResult): void {
    this.assertOpen();
    this.#reconciliation = result;
    this.#reconciliationRequired = result.status === 'needs-review';
  }
}

function initializeDatabase(db: DatabaseSync, project: Project): void {
  configureConnectionSafety(db);
  migrateProjectDatabase(db);
  configureDatabaseDurability(db);
  db.exec('BEGIN IMMEDIATE');
  try {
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
    ).run(
      1,
      'writersblock-project-store',
      CURRENT_DATABASE_VERSION,
      project.id,
      project.createdAt,
      0,
    );
    db.exec('COMMIT');
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw new ProjectStoreError('store-invalid');
  }
}

function prepareWritableDatabase(
  db: DatabaseSync,
  manifest: ProjectManifest,
  probed: VerifiedProjectDatabase,
): void {
  configureConnectionSafety(db);
  const verified = verifyProjectDatabaseReadOnly(db, manifest);
  if (!isDeepStrictEqual(verified, probed)) {
    throw new ProjectStoreError('store-locked');
  }
  migrateProjectDatabase(db);
  configureDatabaseDurability(db);
}

function publishCurrentManifest(
  manifest: ProjectManifest,
  paths: ProjectPaths,
  fileSystem: ProjectFileSystem,
): ProjectManifest {
  const current = createProjectManifest(manifest.project);
  if (isDeepStrictEqual(current, manifest)) return manifest;
  if (fileSystem.exists(paths.manifestTemporary)) fileSystem.remove(paths.manifestTemporary);
  fileSystem.writeUtf8Exclusive(paths.manifestTemporary, `${JSON.stringify(current, null, 2)}\n`);
  fileSystem.syncFile(paths.manifestTemporary);
  fileSystem.rename(paths.manifestTemporary, paths.manifest);
  fileSystem.syncDirectory(dirname(paths.manifest));
  return current;
}

function closeDatabaseNoThrow(db: DatabaseSync | undefined): void {
  try {
    db?.close();
  } catch {
    // Cleanup must not replace the bounded operation error.
  }
}

function mapReadOnlyOpenError(error: unknown): never {
  if (error instanceof ProjectStoreError) throw error;
  const classification = classifySqliteFailure(error);
  if (classification === 'locked') throw new ProjectStoreError('store-locked');
  if (classification === 'corrupt') throw new ProjectStoreError('store-corrupt');
  if (classification === 'io') throw new ProjectStoreError('store-io-failed');
  throw new ProjectStoreError('store-io-failed');
}

function verifyDatabaseBeforeWritableOpen(
  path: string,
  manifest: ProjectManifest,
  dependencies: ProjectStoreDependencies,
): VerifiedProjectDatabase {
  let probe: DatabaseSync | undefined;
  try {
    probe = dependencies.databases.openReadOnly(path);
    configureReadOnlyConnection(probe);
    return verifyProjectDatabaseReadOnly(probe, manifest);
  } catch (error) {
    mapReadOnlyOpenError(error);
  } finally {
    closeDatabaseNoThrow(probe);
  }
}

function reconciliationResult(
  changes: readonly ProjectReconciliationChange[],
): ProjectReconciliationResult {
  const [first, ...rest] = changes;
  if (first === undefined) return { status: 'clean', changes: [], issues: [] };
  return {
    status: 'reconciled',
    changes: [first, ...rest],
    issues: [],
  };
}

function filesystemChangedResult(): ProjectReconciliationResult {
  return {
    status: 'needs-review',
    changes: [],
    issues: [
      {
        code: 'filesystem-changed',
        artifactIds: [],
        relativePaths: [],
      },
    ],
  };
}

function mapRuntimeError(error: unknown): never {
  if (error instanceof ProjectStoreError) throw error;
  if (error instanceof DatabaseMigrationError) {
    if (error.code === 'database-version-newer') {
      throw new ProjectStoreError('store-version-newer');
    }
    throw new ProjectStoreError('store-invalid');
  }
  if (error instanceof ProjectManifestError) {
    if (
      error.code === 'manifest-version-newer' ||
      error.code === 'manifest-store-version-newer' ||
      error.code === 'manifest-project-version-newer'
    ) {
      throw new ProjectStoreError('store-version-newer');
    }
    throw new ProjectStoreError('store-invalid');
  }
  if (error instanceof z.ZodError) throw new ProjectStoreError('store-invalid');
  const classification = classifySqliteFailure(error);
  if (classification === 'locked') throw new ProjectStoreError('store-locked');
  if (classification === 'corrupt') throw new ProjectStoreError('store-corrupt');
  if (classification === 'io') throw new ProjectStoreError('store-io-failed');
  throw new ProjectStoreError('store-io-failed');
}

function restoreRecoverablePrimary(
  reason: 'missing' | 'corrupt',
  paths: ProjectPaths,
  manifest: ProjectManifest,
  dependencies: ProjectStoreDependencies,
): ProjectBackupRestoreResult {
  const selection = inspectBackupCandidates({
    backupDirectory: paths.backups,
    databases: dependencies.databases,
    fileSystem: dependencies.fileSystem,
    manifest,
  });
  if (selection.status === 'newer') throw new ProjectStoreError('store-version-newer');
  if (selection.status === 'ambiguous') {
    throw new ProjectStoreError('store-recovery-required');
  }
  if (selection.status === 'unavailable') throw new ProjectStoreError('store-io-failed');
  if (selection.status !== 'selected') {
    throw new ProjectStoreError(reason === 'missing' ? 'project-not-found' : 'store-corrupt');
  }
  return restoreProjectBackup({
    hiddenDirectory: paths.hidden,
    databasePath: paths.database,
    backupDirectory: paths.backups,
    manifest,
    databases: dependencies.databases,
    fileSystem: dependencies.fileSystem,
    candidate: selection.candidate,
    createAttemptId: dependencies.backup.createBackupId,
  });
}

export function createProjectStoreRuntime(
  dependencies: ProjectStoreDependencies,
): ProjectStoreRuntime {
  return {
    create(input) {
      const paths = projectPaths(input.projectDirectory);
      let db: DatabaseSync | undefined;
      let databaseCreated = false;
      let manifestPublished = false;
      try {
        const project = ProjectSchema.parse(input.project);
        const manifest = createProjectManifest(project);
        if (
          dependencies.fileSystem.exists(paths.manifest) ||
          dependencies.fileSystem.exists(paths.database)
        ) {
          throw new ProjectStoreError('project-already-exists');
        }
        dependencies.fileSystem.makeDirectory(paths.root);
        dependencies.fileSystem.makeDirectory(paths.hidden);
        dependencies.fileSystem.makeDirectory(paths.staging);
        dependencies.fileSystem.makeDirectory(paths.backups);
        dependencies.fileSystem.writeUtf8Exclusive(paths.database, '');
        databaseCreated = true;
        db = dependencies.databases.open(paths.database);
        initializeDatabase(db, project);
        dependencies.fileSystem.syncDirectory(paths.hidden);
        dependencies.fileSystem.writeUtf8Exclusive(
          paths.manifestTemporary,
          `${JSON.stringify(manifest, null, 2)}\n`,
        );
        dependencies.fileSystem.syncFile(paths.manifestTemporary);
        dependencies.fileSystem.rename(paths.manifestTemporary, paths.manifest);
        manifestPublished = true;
        dependencies.fileSystem.syncDirectory(dirname(paths.manifest));
        return new SqliteProjectStore(
          manifest,
          { status: 'normal' },
          db,
          dependencies.fileSystem,
          paths,
          dependencies.databases,
          dependencies.backup,
          dependencies.completedWritePhase,
        );
      } catch (error) {
        closeDatabaseNoThrow(db);
        if (databaseCreated && !manifestPublished) {
          for (const ownedPath of [
            paths.manifestTemporary,
            `${paths.database}-shm`,
            `${paths.database}-wal`,
            paths.database,
          ]) {
            try {
              dependencies.fileSystem.remove(ownedPath);
            } catch {
              // Preserve the bounded creation failure and leave any evidence for manual recovery.
            }
          }
        }
        mapRuntimeError(error);
      }
    },

    open(input) {
      const paths = projectPaths(input.projectDirectory);
      let db: DatabaseSync | undefined;
      try {
        verifyOwnedProjectScaffoldPaths(paths, dependencies.fileSystem);
        let manifest = parseProjectManifestJson(dependencies.fileSystem.readUtf8(paths.manifest));
        let startup: ProjectStoreStartupStatus = { status: 'normal' };
        if (hasPendingProjectBackupRestore(paths.hidden, dependencies.fileSystem)) {
          const restored = restoreProjectBackup({
            hiddenDirectory: paths.hidden,
            databasePath: paths.database,
            backupDirectory: paths.backups,
            manifest,
            databases: dependencies.databases,
            fileSystem: dependencies.fileSystem,
            createAttemptId: dependencies.backup.createBackupId,
          });
          startup = {
            status: 'restored',
            backupId: restored.backup.id,
            primaryPreserved: restored.primaryPreserved,
          };
        } else if (dependencies.fileSystem.entryKind(paths.database) === 'missing') {
          verifyMissingPrimaryRecoveryFamily(paths, dependencies.fileSystem);
          const restored = restoreRecoverablePrimary('missing', paths, manifest, dependencies);
          startup = {
            status: 'restored',
            backupId: restored.backup.id,
            primaryPreserved: restored.primaryPreserved,
          };
        }
        verifyOwnedProjectPaths(paths, dependencies.fileSystem);
        manifest = parseProjectManifestJson(dependencies.fileSystem.readUtf8(paths.manifest));
        let probed: VerifiedProjectDatabase;
        try {
          probed = verifyDatabaseBeforeWritableOpen(paths.database, manifest, dependencies);
        } catch (error) {
          if (
            startup.status !== 'restored' &&
            error instanceof ProjectStoreError &&
            error.code === 'store-corrupt'
          ) {
            const restored = restoreRecoverablePrimary('corrupt', paths, manifest, dependencies);
            startup = {
              status: 'restored',
              backupId: restored.backup.id,
              primaryPreserved: restored.primaryPreserved,
            };
            verifyOwnedProjectPaths(paths, dependencies.fileSystem);
            probed = verifyDatabaseBeforeWritableOpen(paths.database, manifest, dependencies);
          } else {
            throw error;
          }
        }
        verifyOwnedProjectPaths(paths, dependencies.fileSystem);
        db = dependencies.databases.open(paths.database);
        prepareWritableDatabase(db, manifest, probed);
        manifest = publishCurrentManifest(manifest, paths, dependencies.fileSystem);
        const store = new SqliteProjectStore(
          manifest,
          startup,
          db,
          dependencies.fileSystem,
          paths,
          dependencies.databases,
          dependencies.backup,
          dependencies.completedWritePhase,
        );
        const finishStartup = () => {
          runWalCheckpoint(db!, 'PASSIVE');
          return store;
        };
        const graph = store.readGraph();
        recoverArtifactWrite({
          database: db,
          fileSystem: dependencies.fileSystem,
          graph,
          projectRoot: paths.root,
          stagingDirectory: paths.staging,
        });
        const recoveredGraph = store.readGraph();
        const fileStates = store.artifactFiles.list();
        const plan = planProjectFileReconciliation({
          graph: recoveredGraph,
          fileStates,
          scan: dependencies.projectFiles.scan(paths.root),
        });
        if (plan.status === 'needs-review') {
          store.setReconciliation({
            status: 'needs-review',
            changes: [],
            issues: plan.issues,
          });
          return finishStartup();
        }
        if (plan.actions.length === 0) return finishStartup();

        const confirmedPlan = planProjectFileReconciliation({
          graph: recoveredGraph,
          fileStates,
          scan: dependencies.projectFiles.scan(paths.root),
        });
        if (confirmedPlan.status === 'needs-review') {
          store.setReconciliation({
            status: 'needs-review',
            changes: [],
            issues: confirmedPlan.issues,
          });
          return finishStartup();
        }
        if (!isDeepStrictEqual(confirmedPlan, plan)) {
          store.setReconciliation(filesystemChangedResult());
          return finishStartup();
        }

        try {
          const changes = applyProjectFileReconciliation({
            database: db,
            plan,
            graph: recoveredGraph,
            fileStates,
            now: dependencies.reconciliation.now,
            createArtifactId: dependencies.reconciliation.createArtifactId,
            createArtifactVersionId: dependencies.reconciliation.createArtifactVersionId,
            confirmFilesystem: () => {
              try {
                return isDeepStrictEqual(
                  planProjectFileReconciliation({
                    graph: recoveredGraph,
                    fileStates,
                    scan: dependencies.projectFiles.scan(paths.root),
                  }),
                  plan,
                );
              } catch {
                return false;
              }
            },
          });
          store.readGraph();
          store.setReconciliation(reconciliationResult(changes));
        } catch (error) {
          if (error instanceof ProjectStoreError && error.code === 'write-conflict') {
            store.setReconciliation(filesystemChangedResult());
            return finishStartup();
          }
          throw error;
        }
        return finishStartup();
      } catch (error) {
        closeDatabaseNoThrow(db);
        mapRuntimeError(error);
      }
    },
  };
}

const defaultRuntime = createProjectStoreRuntime(nodeProjectStoreDependencies);

export function createWritingProjectStore(
  input: CreateWritingProjectStoreInput,
): WritingProjectStore {
  return defaultRuntime.create(input);
}

export function openWritingProjectStore(input: OpenWritingProjectStoreInput): WritingProjectStore {
  return defaultRuntime.open(input);
}
