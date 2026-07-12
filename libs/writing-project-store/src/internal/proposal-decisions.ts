import type { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSchema,
  ArtifactVersionSchema,
  CURRENT_SCHEMA_VERSION,
  DecisionSchema,
  acceptRevisionProposal,
  applyRevisionProposal,
  hashContent,
  rejectRevisionProposal,
  transitionDecision,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactVersion,
  type Decision,
  type RevisionProposal,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import type { AcceptRevisionProposalCommand, RejectRevisionProposalCommand } from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import { insertDecision } from './decisions.js';
import { updateRevisionProposal } from './revision-proposals.js';
import { advanceStoreRevision } from './store-metadata.js';
import { transaction } from './writes.js';

export interface PreparedProposalAcceptance {
  readonly beforeProposal: RevisionProposal;
  readonly proposal: RevisionProposal;
  readonly decision: Decision;
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
}

function pendingDecision(
  graph: WritingProjectGraph,
  command: AcceptRevisionProposalCommand | RejectRevisionProposalCommand,
  decisionType: 'accept-proposal' | 'reject-proposal',
  reason: string | null,
): Decision {
  return DecisionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'decision',
    id: command.decisionId,
    projectId: graph.project.id,
    decisionType,
    target: { type: 'proposal', proposalId: command.proposalId },
    status: 'pending',
    actor: { type: 'writer' },
    reason,
    resultVersionId: null,
    createdAt: command.decidedAt,
    updatedAt: command.decidedAt,
  });
}

function findProposal(graph: WritingProjectGraph, proposalId: RevisionProposal['id']) {
  const proposal = graph.revisionProposals.find((candidate) => candidate.id === proposalId);
  if (proposal === undefined) throw new ProjectStoreError('write-conflict');
  return proposal;
}

export function prepareProposalAcceptance(
  graph: WritingProjectGraph,
  command: AcceptRevisionProposalCommand,
): PreparedProposalAcceptance {
  const beforeProposal = findProposal(graph, command.proposalId);
  if (Date.parse(command.decidedAt) < Date.parse(beforeProposal.updatedAt)) {
    throw new ProjectStoreError('write-conflict');
  }
  const currentArtifact = graph.artifacts.find(
    (candidate) => candidate.id === beforeProposal.targetArtifactId,
  );
  const baseVersion = graph.artifactVersions.find(
    (candidate) => candidate.id === beforeProposal.baseVersionId,
  );
  if (currentArtifact === undefined || baseVersion === undefined) {
    throw new ProjectStoreError('write-conflict');
  }
  const pending = pendingDecision(graph, command, 'accept-proposal', null);
  const evaluation =
    beforeProposal.evaluationId === null
      ? undefined
      : graph.evaluations.find((candidate) => candidate.id === beforeProposal.evaluationId);
  let proposal: RevisionProposal;
  try {
    proposal = acceptRevisionProposal(
      beforeProposal,
      currentArtifact,
      graph.artifactVersions,
      evaluation,
      pending,
      command.decidedAt,
    );
  } catch {
    throw new ProjectStoreError('write-conflict');
  }
  const content = applyRevisionProposal(beforeProposal, baseVersion);
  const version = ArtifactVersionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact-version',
    id: command.resultVersionId,
    projectId: graph.project.id,
    artifactId: currentArtifact.id,
    ordinal: baseVersion.ordinal + 1,
    parentVersionId: baseVersion.id,
    content,
    contentHash: hashContent(content),
    origin: {
      type: 'proposal-acceptance',
      proposalId: proposal.id,
      decisionId: pending.id,
    },
    createdAt: command.decidedAt,
  });
  const artifact = ArtifactSchema.parse({
    ...currentArtifact,
    currentVersionId: version.id,
    updatedAt: command.decidedAt,
  });
  const decision = transitionDecision(pending, 'committed', command.decidedAt, {
    resultVersionId: version.id,
  });
  return { beforeProposal, proposal, decision, artifact, version };
}

export function commitProposalRejection(
  database: DatabaseSync,
  graph: WritingProjectGraph,
  command: RejectRevisionProposalCommand,
): void {
  const beforeProposal = findProposal(graph, command.proposalId);
  if (Date.parse(command.decidedAt) < Date.parse(beforeProposal.updatedAt)) {
    throw new ProjectStoreError('write-conflict');
  }
  const pending = pendingDecision(graph, command, 'reject-proposal', command.reason);
  let proposal: RevisionProposal;
  let decision: Decision;
  try {
    proposal = rejectRevisionProposal(beforeProposal, pending, command.decidedAt);
    decision = transitionDecision(pending, 'committed', command.decidedAt);
  } catch {
    throw new ProjectStoreError('write-conflict');
  }
  const nextGraph: WritingProjectGraph = {
    ...graph,
    revisionProposals: graph.revisionProposals.map((candidate) =>
      candidate.id === proposal.id ? proposal : candidate,
    ),
    decisions: [...graph.decisions, decision],
  };
  if (!validateWritingProjectGraph(nextGraph).valid) {
    throw new ProjectStoreError('write-conflict');
  }
  try {
    transaction(database, () => {
      insertDecision(database, decision);
      updateRevisionProposal(database, beforeProposal, proposal);
      advanceStoreRevision(database);
    });
  } catch (error) {
    if (error instanceof ProjectStoreError) throw error;
    throw new ProjectStoreError('store-io-failed');
  }
}
