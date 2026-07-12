import { basename, extname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  projectRelativeMarkdownPathKey,
  TimestampSchema,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactId,
  type ArtifactVersion,
  type ArtifactVersionId,
  type Timestamp,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import type { ArtifactFileAvailability, ProjectReconciliationChange } from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import type {
  ProjectFileReconciliationAction,
  ProjectFileReconciliationPlan,
} from './reconciliation.js';
import { advanceStoreRevision } from './store-metadata.js';
import { markRevisionProposalsStale } from './revision-proposals.js';

export interface ApplyProjectFileReconciliationRequest {
  readonly database: DatabaseSync;
  readonly plan: Extract<ProjectFileReconciliationPlan, { status: 'ready' }>;
  readonly graph: WritingProjectGraph;
  readonly fileStates: readonly ArtifactFileAvailability[];
  readonly now: () => Timestamp;
  readonly createArtifactId: () => ArtifactId;
  readonly createArtifactVersionId: () => ArtifactVersionId;
  readonly confirmFilesystem: () => boolean;
}

interface Projection {
  readonly artifacts: Map<ArtifactId, Artifact>;
  readonly versions: Map<ArtifactVersionId, ArtifactVersion>;
  readonly states: Map<ArtifactId, ArtifactFileAvailability>;
  readonly addedArtifactIds: Set<ArtifactId>;
  readonly addedVersionIds: Set<ArtifactVersionId>;
  readonly changedArtifactIds: Set<ArtifactId>;
  readonly changedStateIds: Set<ArtifactId>;
  readonly refreshedSearchIds: Set<ArtifactId>;
  readonly changes: ProjectReconciliationChange[];
}

function titleFromPath(relativePath: string): string {
  const raw = basename(relativePath, extname(relativePath)).replace(/[-_]+/g, ' ').trim();
  return (raw || 'Untitled').slice(0, 240);
}

function currentVersion(
  artifact: Artifact,
  versions: ReadonlyMap<ArtifactVersionId, ArtifactVersion>,
): ArtifactVersion {
  const version = versions.get(artifact.currentVersionId);
  if (version === undefined) throw new ProjectStoreError('store-invalid');
  return version;
}

function requiredMapValue<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new ProjectStoreError('store-invalid');
  return value;
}

function validateActionBaseline(
  action: Exclude<ProjectFileReconciliationAction, { kind: 'addition' }>,
  artifacts: ReadonlyMap<ArtifactId, Artifact>,
  states: ReadonlyMap<ArtifactId, ArtifactFileAvailability>,
): void {
  const artifact = artifacts.get(action.artifactId);
  const state = states.get(action.artifactId);
  if (
    artifact === undefined ||
    state === undefined ||
    artifact.currentVersionId !== action.expectedVersionId ||
    artifact.relativePath !== action.expectedRelativePath ||
    (action.kind === 'availability-change' && state.status !== action.expectedStatus)
  ) {
    throw new ProjectStoreError('write-conflict');
  }
}

function projectChanges(
  request: ApplyProjectFileReconciliationRequest,
  timestamp: Timestamp,
): Projection {
  const artifacts = new Map(request.graph.artifacts.map((artifact) => [artifact.id, artifact]));
  const versions = new Map(request.graph.artifactVersions.map((version) => [version.id, version]));
  const states = new Map(request.fileStates.map((state) => [state.artifactId, state]));
  if (states.size !== request.fileStates.length || states.size !== artifacts.size) {
    throw new ProjectStoreError('store-invalid');
  }

  const addedArtifactIds = new Set<ArtifactId>();
  const addedVersionIds = new Set<ArtifactVersionId>();
  const changedArtifactIds = new Set<ArtifactId>();
  const changedStateIds = new Set<ArtifactId>();
  const refreshedSearchIds = new Set<ArtifactId>();
  const changes: ProjectReconciliationChange[] = [];
  const baselineArtifacts = new Map(artifacts);
  const baselineStates = new Map(states);

  for (const action of request.plan.actions) {
    if (action.kind === 'addition') {
      const artifactId = request.createArtifactId();
      const versionId = request.createArtifactVersionId();
      if (artifacts.has(artifactId) || versions.has(versionId)) {
        throw new ProjectStoreError('write-conflict');
      }
      const version = ArtifactVersionSchema.parse({
        schemaVersion: 1,
        kind: 'artifact-version',
        id: versionId,
        projectId: request.graph.project.id,
        artifactId,
        ordinal: 1,
        parentVersionId: null,
        content: action.file.content,
        contentHash: action.file.contentHash,
        origin: {
          type: 'import',
          sourcePath: action.file.relativePath,
          sourceContentHash: action.file.contentHash,
        },
        createdAt: timestamp,
      });
      const artifact = ArtifactSchema.parse({
        schemaVersion: 1,
        kind: 'artifact',
        id: artifactId,
        projectId: request.graph.project.id,
        artifactType: BUILTIN_ARTIFACT_TYPES.other,
        title: titleFromPath(action.file.relativePath),
        relativePath: action.file.relativePath,
        canonicalStatus: 'canonical',
        lifecycleStatus: 'active',
        currentVersionId: versionId,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      artifacts.set(artifact.id, artifact);
      versions.set(version.id, version);
      states.set(artifact.id, {
        artifactId: artifact.id,
        status: 'present',
        changedAt: timestamp,
      });
      addedArtifactIds.add(artifact.id);
      addedVersionIds.add(version.id);
      refreshedSearchIds.add(artifact.id);
      changes.push({
        kind: 'addition',
        artifactId: artifact.id,
        relativePath: artifact.relativePath,
        versionId: version.id,
      });
      continue;
    }

    validateActionBaseline(action, baselineArtifacts, baselineStates);
    const artifact = artifacts.get(action.artifactId);
    if (artifact === undefined) throw new ProjectStoreError('store-invalid');

    if (action.kind === 'path-change') {
      const updated = ArtifactSchema.parse({
        ...artifact,
        relativePath: action.relativePath,
        updatedAt: timestamp,
      });
      artifacts.set(updated.id, updated);
      changedArtifactIds.add(updated.id);
      changes.push({
        kind: 'path-changed',
        artifactId: updated.id,
        previousRelativePath: action.expectedRelativePath,
        relativePath: updated.relativePath,
      });
      continue;
    }

    if (action.kind === 'external-edit') {
      const base = currentVersion(artifact, versions);
      const version = ArtifactVersionSchema.parse({
        schemaVersion: 1,
        kind: 'artifact-version',
        id: request.createArtifactVersionId(),
        projectId: artifact.projectId,
        artifactId: artifact.id,
        ordinal: base.ordinal + 1,
        parentVersionId: base.id,
        content: action.file.content,
        contentHash: action.file.contentHash,
        origin: { type: 'writer-edit' },
        createdAt: timestamp,
      });
      if (versions.has(version.id)) throw new ProjectStoreError('write-conflict');
      const updated = ArtifactSchema.parse({
        ...artifact,
        currentVersionId: version.id,
        updatedAt: timestamp,
      });
      versions.set(version.id, version);
      artifacts.set(updated.id, updated);
      addedVersionIds.add(version.id);
      changedArtifactIds.add(updated.id);
      refreshedSearchIds.add(updated.id);
      changes.push({
        kind: 'external-edit',
        artifactId: updated.id,
        relativePath: updated.relativePath,
        previousVersionId: base.id,
        versionId: version.id,
      });
      continue;
    }

    const updatedState: ArtifactFileAvailability = {
      artifactId: artifact.id,
      status: action.status,
      changedAt: timestamp,
    };
    if (Date.parse(updatedState.changedAt) < Date.parse(artifact.createdAt)) {
      throw new ProjectStoreError('write-conflict');
    }
    states.set(artifact.id, updatedState);
    changedStateIds.add(artifact.id);
    changes.push({
      kind: action.status === 'missing' ? 'became-missing' : 'became-present',
      artifactId: artifact.id,
      relativePath: action.relativePath,
    });
  }

  const graph: WritingProjectGraph = {
    ...request.graph,
    artifacts: [...artifacts.values()],
    artifactVersions: [...versions.values()],
  };
  if (!validateWritingProjectGraph(graph).valid) throw new ProjectStoreError('write-conflict');
  return {
    artifacts,
    versions,
    states,
    addedArtifactIds,
    addedVersionIds,
    changedArtifactIds,
    changedStateIds,
    refreshedSearchIds,
    changes,
  };
}

function assertDatabaseBaselines(
  database: DatabaseSync,
  request: ApplyProjectFileReconciliationRequest,
): void {
  const artifacts = new Map(request.graph.artifacts.map((artifact) => [artifact.id, artifact]));
  const versions = new Map(request.graph.artifactVersions.map((version) => [version.id, version]));
  const states = new Map(request.fileStates.map((state) => [state.artifactId, state]));
  const seen = new Set<ArtifactId>();
  for (const action of request.plan.actions) {
    if (action.kind === 'addition' || seen.has(action.artifactId)) continue;
    seen.add(action.artifactId);
    const artifact = artifacts.get(action.artifactId);
    const version = artifact === undefined ? undefined : versions.get(artifact.currentVersionId);
    const state = states.get(action.artifactId);
    if (artifact === undefined || version === undefined || state === undefined) {
      throw new ProjectStoreError('store-invalid');
    }
    const row = database
      .prepare(
        `SELECT artifacts.project_id, artifacts.current_version_id, artifacts.relative_path,
                artifacts.record_json AS artifact_record_json,
                versions.ordinal, versions.content_hash,
                versions.record_json AS version_record_json,
                states.status, states.changed_at
         FROM artifacts
         JOIN artifact_file_states AS states ON states.artifact_id = artifacts.id
         JOIN artifact_versions AS versions
           ON versions.id = artifacts.current_version_id
          AND versions.artifact_id = artifacts.id
          AND versions.project_id = artifacts.project_id
         WHERE artifacts.id = ? AND artifacts.project_id = states.project_id`,
      )
      .get(action.artifactId);
    if (
      row?.project_id !== artifact.projectId ||
      row?.current_version_id !== action.expectedVersionId ||
      row.relative_path !== action.expectedRelativePath ||
      row.artifact_record_json !== JSON.stringify(artifact) ||
      row.ordinal !== version.ordinal ||
      row.content_hash !== version.contentHash ||
      row.version_record_json !== JSON.stringify(version) ||
      row.status !== state.status ||
      row.changed_at !== state.changedAt
    ) {
      throw new ProjectStoreError('write-conflict');
    }
  }
}

function insertVersion(database: DatabaseSync, version: ArtifactVersion): void {
  database
    .prepare('INSERT INTO artifact_versions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(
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
}

function insertArtifact(database: DatabaseSync, artifact: Artifact): void {
  database
    .prepare('INSERT INTO artifacts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(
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
}

function applyProjection(
  database: DatabaseSync,
  request: ApplyProjectFileReconciliationRequest,
  projection: Projection,
): void {
  const originalArtifacts = new Map(
    request.graph.artifacts.map((artifact) => [artifact.id, artifact]),
  );
  const originalStates = new Map(request.fileStates.map((state) => [state.artifactId, state]));

  for (const id of projection.addedArtifactIds) {
    const artifact = requiredMapValue(projection.artifacts, id);
    const version = requiredMapValue(projection.versions, artifact.currentVersionId);
    insertArtifact(database, artifact);
    insertVersion(database, version);
    const state = requiredMapValue(projection.states, id);
    database
      .prepare('INSERT INTO artifact_file_states VALUES (?, ?, ?, ?)')
      .run(id, artifact.projectId, state.status, state.changedAt);
  }
  for (const id of projection.addedVersionIds) {
    const version = requiredMapValue(projection.versions, id);
    if (!projection.addedArtifactIds.has(version.artifactId)) insertVersion(database, version);
  }
  for (const id of projection.changedArtifactIds) {
    if (projection.addedArtifactIds.has(id)) continue;
    const before = requiredMapValue(originalArtifacts, id);
    const artifact = requiredMapValue(projection.artifacts, id);
    const result = database
      .prepare(
        `UPDATE artifacts SET
           artifact_type_key = ?, relative_path = ?, relative_path_key = ?,
           current_version_id = ?, canonical_status = ?, lifecycle_status = ?,
           record_json = ?, created_at = ?, updated_at = ?
         WHERE id = ? AND project_id = ? AND current_version_id = ?
           AND relative_path = ? AND record_json = ?`,
      )
      .run(
        artifact.artifactType.key,
        artifact.relativePath,
        projectRelativeMarkdownPathKey(artifact.relativePath),
        artifact.currentVersionId,
        artifact.canonicalStatus,
        artifact.lifecycleStatus,
        JSON.stringify(artifact),
        artifact.createdAt,
        artifact.updatedAt,
        artifact.id,
        artifact.projectId,
        before.currentVersionId,
        before.relativePath,
        JSON.stringify(before),
      );
    if (result.changes !== 1) throw new ProjectStoreError('write-conflict');
    if (before.currentVersionId !== artifact.currentVersionId) {
      markRevisionProposalsStale(database, artifact, artifact.updatedAt);
    }
  }
  for (const id of projection.changedStateIds) {
    const before = requiredMapValue(originalStates, id);
    const state = requiredMapValue(projection.states, id);
    const result = database
      .prepare(
        `UPDATE artifact_file_states SET status = ?, changed_at = ?
         WHERE artifact_id = ? AND status = ? AND changed_at = ?`,
      )
      .run(state.status, state.changedAt, id, before.status, before.changedAt);
    if (result.changes !== 1) throw new ProjectStoreError('write-conflict');
  }
  for (const id of projection.refreshedSearchIds) {
    const artifact = requiredMapValue(projection.artifacts, id);
    const version = currentVersion(artifact, projection.versions);
    database.prepare('DELETE FROM artifact_search WHERE artifact_id = ?').run(id);
    database
      .prepare('INSERT INTO artifact_search (artifact_id, title, content) VALUES (?, ?, ?)')
      .run(id, artifact.title, version.content);
  }
}

export function applyProjectFileReconciliation(
  request: ApplyProjectFileReconciliationRequest,
): readonly ProjectReconciliationChange[] {
  if (request.plan.actions.length === 0) return [];
  const timestamp = TimestampSchema.parse(request.now());
  const projection = projectChanges(request, timestamp);
  let began = false;
  try {
    request.database.exec('BEGIN IMMEDIATE');
    began = true;
    assertDatabaseBaselines(request.database, request);
    if (!request.confirmFilesystem()) throw new ProjectStoreError('write-conflict');
    applyProjection(request.database, request, projection);
    advanceStoreRevision(request.database);
    if (!request.confirmFilesystem()) throw new ProjectStoreError('write-conflict');
    request.database.exec('COMMIT');
    return projection.changes;
  } catch (error) {
    if (request.database.isTransaction) {
      try {
        request.database.exec('ROLLBACK');
      } catch {
        throw new ProjectStoreError('store-recovery-required');
      }
    } else if (began) {
      throw new ProjectStoreError('store-recovery-required');
    }
    if (error instanceof ProjectStoreError) throw error;
    throw new ProjectStoreError(began ? 'write-conflict' : 'store-io-failed');
  }
}
