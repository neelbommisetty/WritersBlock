import { isDeepStrictEqual } from 'node:util';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  DecisionSchema,
  RevisionProposalSchema,
  hashContent,
  projectRelativeMarkdownPathKey,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactVersion,
  type Decision,
  type RevisionProposal,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import { ProjectStoreError } from '../errors.js';
import type { ArtifactWritePhase, ProjectFileSystem } from './ports.js';
import { advanceStoreRevision } from './store-metadata.js';
import { markRevisionProposalsStale } from './revision-proposals.js';
import { updateRevisionProposal } from './revision-proposals.js';
import { insertDecision } from './decisions.js';

export type ArtifactWriteOperation = 'create-artifact' | 'commit-version';

export interface ArtifactWriteRequest {
  readonly operation: ArtifactWriteOperation;
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
  readonly graph: WritingProjectGraph;
  readonly database: DatabaseSync;
  readonly fileSystem: ProjectFileSystem;
  readonly projectRoot: string;
  readonly stagingDirectory: string;
  readonly completedPhase?: (phase: ArtifactWritePhase) => void;
  readonly proposalDecision?: ProposalDecisionWrite;
  readonly versionDecision?: Decision;
}

export interface ProposalDecisionWrite {
  readonly beforeProposal: RevisionProposal;
  readonly proposal: RevisionProposal;
  readonly decision: Decision;
}

export function parseProposalDecisionWrite(value: unknown): ProposalDecisionWrite {
  try {
    if (typeof value !== 'object' || value === null) throw new Error('invalid');
    const candidate = value as Record<string, unknown>;
    return {
      beforeProposal: RevisionProposalSchema.parse(candidate.beforeProposal),
      proposal: RevisionProposalSchema.parse(candidate.proposal),
      decision: DecisionSchema.parse(candidate.decision),
    };
  } catch {
    throw new ProjectStoreError('write-conflict');
  }
}

export function parseVersionDecisionWrite(value: unknown): Decision {
  try {
    return DecisionSchema.parse(value);
  } catch {
    throw new ProjectStoreError('write-conflict');
  }
}

export function transaction(database: DatabaseSync, work: () => void): void {
  database.exec('BEGIN IMMEDIATE');
  try {
    work();
    database.exec('COMMIT');
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK');
    throw error;
  }
}

function sameArtifactBase(current: Artifact, next: Artifact): boolean {
  const stableEntries = (artifact: Artifact): [string, unknown][] =>
    Object.entries(artifact).filter(([key]) => key !== 'currentVersionId' && key !== 'updatedAt');
  return isDeepStrictEqual(stableEntries(current), stableEntries(next));
}

export function validateArtifactWrite(request: ArtifactWriteRequest): ArtifactVersion | undefined {
  const { artifact, graph, operation, proposalDecision, version, versionDecision } = request;
  if (
    artifact.projectId !== graph.project.id ||
    version.projectId !== graph.project.id ||
    version.artifactId !== artifact.id ||
    artifact.currentVersionId !== version.id ||
    artifact.updatedAt !== version.createdAt ||
    hashContent(version.content) !== version.contentHash
  ) {
    throw new ProjectStoreError('write-conflict');
  }

  const currentArtifact = graph.artifacts.find((candidate) => candidate.id === artifact.id);
  const relativePathKey = projectRelativeMarkdownPathKey(artifact.relativePath);
  if (
    graph.artifacts.some(
      (candidate) =>
        candidate.id !== artifact.id &&
        projectRelativeMarkdownPathKey(candidate.relativePath) === relativePathKey,
    )
  ) {
    throw new ProjectStoreError('write-conflict');
  }
  const currentVersion =
    currentArtifact === undefined
      ? undefined
      : graph.artifactVersions.find(
          (candidate) => candidate.id === currentArtifact.currentVersionId,
        );

  if (operation === 'create-artifact') {
    if (
      currentArtifact !== undefined ||
      version.parentVersionId !== null ||
      version.ordinal !== 1
    ) {
      throw new ProjectStoreError('write-conflict');
    }
  } else if (
    currentArtifact === undefined ||
    currentVersion === undefined ||
    !sameArtifactBase(currentArtifact, artifact) ||
    version.parentVersionId !== currentVersion.id ||
    version.ordinal !== currentVersion.ordinal + 1
  ) {
    throw new ProjectStoreError('write-conflict');
  }

  const nextGraph: WritingProjectGraph = {
    ...graph,
    artifacts:
      currentArtifact === undefined
        ? [...graph.artifacts, artifact]
        : graph.artifacts.map((candidate) => (candidate.id === artifact.id ? artifact : candidate)),
    artifactVersions: [...graph.artifactVersions, version],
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
  const proposalOrigin = version.origin.type === 'proposal-acceptance';
  if (
    proposalOrigin !== (proposalDecision !== undefined) ||
    (proposalDecision !== undefined &&
      (!isDeepStrictEqual(
        graph.revisionProposals.find(
          (candidate) => candidate.id === proposalDecision.beforeProposal.id,
        ),
        proposalDecision.beforeProposal,
      ) ||
        proposalDecision.proposal.status !== 'accepted' ||
        proposalDecision.decision.status !== 'committed' ||
        proposalDecision.decision.decisionType !== 'accept-proposal' ||
        proposalDecision.decision.target.type !== 'proposal' ||
        proposalDecision.proposal.id !== proposalDecision.beforeProposal.id ||
        proposalDecision.proposal.decisionId !== proposalDecision.decision.id ||
        version.origin.type !== 'proposal-acceptance' ||
        version.origin.proposalId !== proposalDecision.proposal.id ||
        version.origin.decisionId !== proposalDecision.decision.id ||
        proposalDecision.decision.resultVersionId !== version.id))
  ) {
    throw new ProjectStoreError('write-conflict');
  }
  const restorationOrigin = version.origin.type === 'restore';
  if (
    restorationOrigin !== (versionDecision !== undefined) ||
    (versionDecision !== undefined &&
      (proposalDecision !== undefined ||
        versionDecision.status !== 'committed' ||
        versionDecision.projectId !== graph.project.id ||
        versionDecision.decisionType !== 'restore-version' ||
        versionDecision.target.type !== 'artifact-version' ||
        versionDecision.target.artifactId !== version.artifactId ||
        version.origin.type !== 'restore' ||
        versionDecision.target.sourceVersionId !== version.origin.sourceVersionId ||
        versionDecision.id !== version.origin.decisionId ||
        versionDecision.resultVersionId !== version.id))
  ) {
    throw new ProjectStoreError('write-conflict');
  }
  if (!validateWritingProjectGraph(nextGraph).valid) {
    throw new ProjectStoreError('write-conflict');
  }
  return currentVersion;
}

export function ensureDirectoryDurable(
  fileSystem: ProjectFileSystem,
  projectRoot: string,
  targetDirectory: string,
): void {
  const missing: string[] = [];
  let current = targetDirectory;
  while (current !== projectRoot && !fileSystem.exists(current)) {
    const parent = dirname(current);
    const relativeToRoot = relative(projectRoot, current);
    if (
      parent === current ||
      isAbsolute(relativeToRoot) ||
      relativeToRoot === '..' ||
      relativeToRoot.startsWith(`..${sep}`)
    ) {
      throw new ProjectStoreError('write-conflict');
    }
    missing.push(current);
    current = parent;
  }
  for (const directory of missing.reverse()) {
    fileSystem.makeDirectory(directory);
    fileSystem.syncDirectory(dirname(directory));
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

function updateArtifact(database: DatabaseSync, artifact: Artifact, baseVersionId: string): void {
  const result = database
    .prepare(
      `UPDATE artifacts SET
        schema_version = ?, artifact_type_key = ?, relative_path = ?, relative_path_key = ?,
        current_version_id = ?, canonical_status = ?, lifecycle_status = ?, record_json = ?,
        created_at = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND current_version_id = ?`,
    )
    .run(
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
      artifact.id,
      artifact.projectId,
      baseVersionId,
    );
  if (result.changes !== 1) throw new ProjectStoreError('write-conflict');
}

function markArtifactFilePresent(
  database: DatabaseSync,
  artifact: Artifact,
  changedAt: ArtifactVersion['createdAt'],
): void {
  database
    .prepare(
      `INSERT INTO artifact_file_states (artifact_id, project_id, status, changed_at)
       VALUES (?, ?, 'present', ?)
       ON CONFLICT (artifact_id) DO UPDATE SET
         status = 'present',
         changed_at = excluded.changed_at
       WHERE artifact_file_states.status <> 'present'`,
    )
    .run(artifact.id, artifact.projectId, changedAt);
}

export function promoteWriteIntent(database: DatabaseSync): void {
  transaction(database, () => {
    const result = database
      .prepare("UPDATE write_intents SET state = 'promoted' WHERE write_slot = 1")
      .run();
    if (result.changes !== 1) throw new ProjectStoreError('write-conflict');
  });
}

export function finalizeArtifactWrite(
  database: DatabaseSync,
  operation: ArtifactWriteOperation,
  artifact: Artifact,
  version: ArtifactVersion,
  baseVersionId: string | null,
  proposalDecision?: ProposalDecisionWrite,
  versionDecision?: Decision,
): void {
  transaction(database, () => {
    if (operation === 'create-artifact') insertArtifact(database, artifact);
    insertVersion(database, version);
    if (operation === 'commit-version' && baseVersionId !== null) {
      updateArtifact(database, artifact, baseVersionId);
      if (proposalDecision !== undefined) {
        insertDecision(database, proposalDecision.decision);
        updateRevisionProposal(
          database,
          proposalDecision.beforeProposal,
          proposalDecision.proposal,
        );
      }
      if (versionDecision !== undefined) insertDecision(database, versionDecision);
      markRevisionProposalsStale(database, artifact, version.createdAt);
    }
    markArtifactFilePresent(database, artifact, version.createdAt);
    database.prepare('DELETE FROM artifact_search WHERE artifact_id = ?').run(artifact.id);
    database
      .prepare('INSERT INTO artifact_search (artifact_id, title, content) VALUES (?, ?, ?)')
      .run(artifact.id, artifact.title, version.content);
    advanceStoreRevision(database);
    const deleted = database.prepare('DELETE FROM write_intents WHERE write_slot = 1').run();
    if (deleted.changes !== 1) throw new ProjectStoreError('write-conflict');
  });
}

export function executeArtifactWrite(request: ArtifactWriteRequest): void {
  const { artifact, database, fileSystem, operation, projectRoot, stagingDirectory, version } =
    request;
  const currentVersion = validateArtifactWrite(request);
  const targetPath = join(projectRoot, artifact.relativePath);
  const stagedRelativePath = `.writersblock/staging/${version.id}.tmp`;
  const stagedPath = join(projectRoot, stagedRelativePath);
  let intentMayBeDurable = false;
  let stagedCreated = false;
  try {
    const targetKind = fileSystem.entryKind(targetPath);
    if (
      (operation === 'create-artifact' && targetKind !== 'missing') ||
      (operation === 'commit-version' &&
        (targetKind !== 'file' ||
          hashContent(fileSystem.readUtf8(targetPath)) !== currentVersion?.contentHash))
    ) {
      throw new ProjectStoreError('write-conflict');
    }
    fileSystem.writeUtf8Exclusive(stagedPath, version.content);
    stagedCreated = true;
    fileSystem.syncFile(stagedPath);
    fileSystem.syncDirectory(stagingDirectory);
    request.completedPhase?.('staged');

    intentMayBeDurable = true;
    transaction(database, () => {
      database
        .prepare(
          `INSERT INTO write_intents
            (id, write_slot, project_id, artifact_id, operation, base_version_id, next_version_id,
             target_relative_path, target_relative_path_key, staged_relative_path,
             expected_content_hash, next_artifact_json, next_version_json, state, created_at,
             proposal_decision_json, version_decision_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          `write-${version.id}`,
          1,
          artifact.projectId,
          artifact.id,
          operation,
          currentVersion?.id ?? null,
          version.id,
          artifact.relativePath,
          projectRelativeMarkdownPathKey(artifact.relativePath),
          stagedRelativePath,
          version.contentHash,
          JSON.stringify(artifact),
          JSON.stringify(version),
          'staged',
          version.createdAt,
          request.proposalDecision === undefined ? null : JSON.stringify(request.proposalDecision),
          request.versionDecision === undefined ? null : JSON.stringify(request.versionDecision),
        );
    });
    request.completedPhase?.('intent-committed');
    ensureDirectoryDurable(fileSystem, projectRoot, dirname(targetPath));
    const promotedTargetKind = fileSystem.entryKind(targetPath);
    if (
      (operation === 'create-artifact' && promotedTargetKind !== 'missing') ||
      (operation === 'commit-version' &&
        (promotedTargetKind !== 'file' ||
          hashContent(fileSystem.readUtf8(targetPath)) !== currentVersion?.contentHash))
    ) {
      throw new ProjectStoreError('write-conflict');
    }
    fileSystem.rename(stagedPath, targetPath);
    fileSystem.syncDirectory(dirname(targetPath));
    fileSystem.syncDirectory(stagingDirectory);
    request.completedPhase?.('markdown-promoted');

    promoteWriteIntent(database);
    request.completedPhase?.('intent-promoted');

    finalizeArtifactWrite(
      database,
      operation,
      artifact,
      version,
      currentVersion?.id ?? null,
      request.proposalDecision,
      request.versionDecision,
    );
    request.completedPhase?.('finalized');
  } catch (error) {
    if (!intentMayBeDurable && stagedCreated) {
      try {
        fileSystem.remove(stagedPath);
      } catch {
        throw new ProjectStoreError('store-io-failed');
      }
    }
    if (intentMayBeDurable) throw new ProjectStoreError('store-recovery-required');
    if (error instanceof ProjectStoreError) throw error;
    throw new ProjectStoreError('store-io-failed');
  }
}
