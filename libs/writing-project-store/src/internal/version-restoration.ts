import {
  ArtifactSchema,
  ArtifactVersionSchema,
  CURRENT_SCHEMA_VERSION,
  DecisionSchema,
  hashContent,
  transitionDecision,
  type Artifact,
  type ArtifactVersion,
  type Decision,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import type { RestoreArtifactVersionCommand } from '../contracts.js';
import { ProjectStoreError } from '../errors.js';

export interface PreparedVersionRestoration {
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
  readonly decision: Decision;
}

function isAncestor(
  graph: WritingProjectGraph,
  artifactId: Artifact['id'],
  currentVersionId: ArtifactVersion['id'],
  sourceVersionId: ArtifactVersion['id'],
): boolean {
  const versions = new Map(
    graph.artifactVersions
      .filter((version) => version.artifactId === artifactId)
      .map((version) => [version.id, version]),
  );
  const visited = new Set<string>();
  let cursor = versions.get(currentVersionId);
  while (cursor !== undefined && cursor.parentVersionId !== null) {
    if (visited.has(cursor.id)) return false;
    visited.add(cursor.id);
    if (cursor.parentVersionId === sourceVersionId) return true;
    cursor = versions.get(cursor.parentVersionId);
  }
  return false;
}

export function prepareVersionRestoration(
  graph: WritingProjectGraph,
  command: RestoreArtifactVersionCommand,
): PreparedVersionRestoration {
  const currentArtifact = graph.artifacts.find((artifact) => artifact.id === command.artifactId);
  const currentVersion = graph.artifactVersions.find(
    (version) => version.id === command.expectedCurrentVersionId,
  );
  const sourceVersion = graph.artifactVersions.find(
    (version) => version.id === command.sourceVersionId,
  );
  if (
    currentArtifact === undefined ||
    currentArtifact.currentVersionId !== command.expectedCurrentVersionId ||
    currentVersion === undefined ||
    currentVersion.artifactId !== currentArtifact.id ||
    sourceVersion === undefined ||
    sourceVersion.artifactId !== currentArtifact.id ||
    sourceVersion.id === currentVersion.id ||
    Date.parse(command.restoredAt) < Date.parse(currentArtifact.updatedAt) ||
    !isAncestor(graph, currentArtifact.id, currentVersion.id, sourceVersion.id)
  ) {
    throw new ProjectStoreError('write-conflict');
  }
  const pendingDecision = DecisionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'decision',
    id: command.decisionId,
    projectId: graph.project.id,
    decisionType: 'restore-version',
    target: {
      type: 'artifact-version',
      artifactId: currentArtifact.id,
      sourceVersionId: sourceVersion.id,
    },
    status: 'pending',
    actor: { type: 'writer' },
    reason: null,
    resultVersionId: null,
    createdAt: command.restoredAt,
    updatedAt: command.restoredAt,
  });
  const version = ArtifactVersionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact-version',
    id: command.resultVersionId,
    projectId: graph.project.id,
    artifactId: currentArtifact.id,
    ordinal: currentVersion.ordinal + 1,
    parentVersionId: currentVersion.id,
    content: sourceVersion.content,
    contentHash: hashContent(sourceVersion.content),
    origin: {
      type: 'restore',
      sourceVersionId: sourceVersion.id,
      decisionId: pendingDecision.id,
    },
    createdAt: command.restoredAt,
  });
  const artifact = ArtifactSchema.parse({
    ...currentArtifact,
    currentVersionId: version.id,
    updatedAt: command.restoredAt,
  });
  const decision = transitionDecision(pendingDecision, 'committed', command.restoredAt, {
    resultVersionId: version.id,
  });
  return { artifact, version, decision };
}
