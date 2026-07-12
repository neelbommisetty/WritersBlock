import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSchema,
  ArtifactVersionIdSchema,
  ArtifactVersionSchema,
  hashContent,
  projectRelativeMarkdownPathKey,
  type Decision,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import { ProjectStoreError } from '../errors.js';
import type { ProjectFileSystem } from './ports.js';
import {
  ensureDirectoryDurable,
  finalizeArtifactWrite,
  promoteWriteIntent,
  transaction,
  validateArtifactWrite,
  type ArtifactWriteOperation,
  type ProposalDecisionWrite,
  parseProposalDecisionWrite,
  parseVersionDecisionWrite,
} from './writes.js';

interface RecoveryRequest {
  readonly database: DatabaseSync;
  readonly fileSystem: ProjectFileSystem;
  readonly graph: WritingProjectGraph;
  readonly projectRoot: string;
  readonly stagingDirectory: string;
}

interface WriteIntent {
  readonly id: string;
  readonly operation: ArtifactWriteOperation;
  readonly baseVersionId: string | null;
  readonly stagedRelativePath: string;
  readonly state: 'staged' | 'promoted';
  readonly artifact: ReturnType<typeof ArtifactSchema.parse>;
  readonly version: ReturnType<typeof ArtifactVersionSchema.parse>;
  readonly proposalDecision?: ProposalDecisionWrite;
  readonly versionDecision?: Decision;
}

function recoveryRequired(): never {
  throw new ProjectStoreError('store-recovery-required');
}

function parseIntent(row: Record<string, unknown>, request: RecoveryRequest): WriteIntent {
  try {
    const artifact = ArtifactSchema.parse(JSON.parse(String(row.next_artifact_json)));
    const version = ArtifactVersionSchema.parse(JSON.parse(String(row.next_version_json)));
    const operation = row.operation;
    const state = row.state;
    const baseVersionId = row.base_version_id;
    const stagedRelativePath = row.staged_relative_path;
    const id = row.id;
    const serializedProposalDecision = row.proposal_decision_json;
    if (serializedProposalDecision !== null && typeof serializedProposalDecision !== 'string') {
      recoveryRequired();
    }
    const proposalDecision =
      serializedProposalDecision === null
        ? undefined
        : parseProposalDecisionWrite(JSON.parse(serializedProposalDecision));
    const serializedVersionDecision = row.version_decision_json;
    if (serializedVersionDecision !== null && typeof serializedVersionDecision !== 'string') {
      recoveryRequired();
    }
    const versionDecision =
      serializedVersionDecision === null
        ? undefined
        : parseVersionDecisionWrite(JSON.parse(serializedVersionDecision));
    if (
      (operation !== 'create-artifact' && operation !== 'commit-version') ||
      (state !== 'staged' && state !== 'promoted') ||
      (baseVersionId !== null && typeof baseVersionId !== 'string') ||
      typeof stagedRelativePath !== 'string' ||
      typeof id !== 'string' ||
      id !== `write-${version.id}` ||
      stagedRelativePath !== `.writersblock/staging/${version.id}.tmp` ||
      row.project_id !== artifact.projectId ||
      row.artifact_id !== artifact.id ||
      row.next_version_id !== version.id ||
      row.target_relative_path !== artifact.relativePath ||
      row.target_relative_path_key !== projectRelativeMarkdownPathKey(artifact.relativePath) ||
      row.expected_content_hash !== version.contentHash
    ) {
      recoveryRequired();
    }
    const currentVersion = validateArtifactWrite({
      operation,
      artifact,
      version,
      graph: request.graph,
      database: request.database,
      fileSystem: request.fileSystem,
      projectRoot: request.projectRoot,
      stagingDirectory: request.stagingDirectory,
      proposalDecision,
      versionDecision,
    });
    if ((currentVersion?.id ?? null) !== baseVersionId) recoveryRequired();
    return {
      id,
      operation,
      baseVersionId,
      stagedRelativePath,
      state,
      artifact,
      version,
      proposalDecision,
      versionDecision,
    };
  } catch (error) {
    if (error instanceof ProjectStoreError && error.code === 'store-recovery-required') throw error;
    recoveryRequired();
  }
}

function contentHashAt(fileSystem: ProjectFileSystem, path: string): string | undefined {
  const kind = fileSystem.entryKind(path);
  if (kind === 'missing') return undefined;
  if (kind !== 'file') recoveryRequired();
  return hashContent(fileSystem.readUtf8(path));
}

function cleanOwnedOrphanStages(fileSystem: ProjectFileSystem, stagingDirectory: string): void {
  let removed = false;
  for (const entry of fileSystem.listDirectory(stagingDirectory)) {
    if (!entry.endsWith('.tmp')) continue;
    const versionId = entry.slice(0, -'.tmp'.length);
    if (!ArtifactVersionIdSchema.safeParse(versionId).success) continue;
    const ownedPath = join(stagingDirectory, entry);
    if (fileSystem.entryKind(ownedPath) !== 'file') continue;
    fileSystem.remove(ownedPath);
    removed = true;
  }
  if (removed) fileSystem.syncDirectory(stagingDirectory);
}

function deleteIntent(database: DatabaseSync, id: string): void {
  transaction(database, () => {
    const result = database.prepare('DELETE FROM write_intents WHERE id = ?').run(id);
    if (result.changes !== 1) recoveryRequired();
  });
}

export function recoverArtifactWrite(request: RecoveryRequest): void {
  try {
    const rows = request.database.prepare('SELECT * FROM write_intents').all();
    if (rows.length === 0) {
      cleanOwnedOrphanStages(request.fileSystem, request.stagingDirectory);
      return;
    }
    if (rows.length !== 1) recoveryRequired();
    const intent = parseIntent(rows[0], request);
    const targetPath = join(request.projectRoot, intent.artifact.relativePath);
    const stagedPath = join(request.projectRoot, intent.stagedRelativePath);
    const targetHash = contentHashAt(request.fileSystem, targetPath);
    const stagedHash = contentHashAt(request.fileSystem, stagedPath);
    const expectedHash = intent.version.contentHash;
    const baseHash =
      intent.baseVersionId === null
        ? undefined
        : request.graph.artifactVersions.find((version) => version.id === intent.baseVersionId)
            ?.contentHash;
    const priorTargetIsComplete =
      intent.operation === 'create-artifact' ? targetHash === undefined : targetHash === baseHash;

    if (targetHash === expectedHash) {
      if (stagedHash !== undefined && stagedHash !== expectedHash) recoveryRequired();
      request.fileSystem.syncDirectory(dirname(targetPath));
      request.fileSystem.syncDirectory(request.stagingDirectory);
      if (stagedHash === expectedHash) {
        if (request.fileSystem.entryKind(stagedPath) !== 'file') recoveryRequired();
        request.fileSystem.remove(stagedPath);
        request.fileSystem.syncDirectory(request.stagingDirectory);
      }
      if (intent.state === 'staged') promoteWriteIntent(request.database);
      finalizeArtifactWrite(
        request.database,
        intent.operation,
        intent.artifact,
        intent.version,
        intent.baseVersionId,
        intent.proposalDecision,
        intent.versionDecision,
      );
      return;
    }

    if (intent.state === 'promoted') recoveryRequired();
    if (stagedHash === expectedHash && priorTargetIsComplete) {
      ensureDirectoryDurable(request.fileSystem, request.projectRoot, dirname(targetPath));
      request.fileSystem.rename(stagedPath, targetPath);
      request.fileSystem.syncDirectory(dirname(targetPath));
      request.fileSystem.syncDirectory(request.stagingDirectory);
      promoteWriteIntent(request.database);
      finalizeArtifactWrite(
        request.database,
        intent.operation,
        intent.artifact,
        intent.version,
        intent.baseVersionId,
        intent.proposalDecision,
        intent.versionDecision,
      );
      return;
    }

    if (priorTargetIsComplete && stagedHash === undefined) {
      deleteIntent(request.database, intent.id);
      return;
    }
    recoveryRequired();
  } catch (error) {
    if (error instanceof ProjectStoreError && error.code === 'store-recovery-required') throw error;
    throw new ProjectStoreError('store-recovery-required');
  }
}
