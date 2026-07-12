import { z } from 'zod';

import { computeProposalFingerprint, hashContent } from './hashing.js';

import type {
  AgentOutputProvenance,
  AgentRun,
  Artifact,
  ArtifactRelation,
  ArtifactVersion,
  Conversation,
  Decision,
  Evaluation,
  GroundedCitation,
  Message,
  Project,
  ProjectMemory,
  RevisionProposal,
  ToolActivity,
  WritingProjectRecord,
} from './schemas.js';
import { CURRENT_SCHEMA_VERSION, WritingProjectRecordSchema } from './schemas.js';

export type ProposalBaseCheck =
  | { kind: 'current'; artifactId: Artifact['id']; versionId: ArtifactVersion['id'] }
  | {
      kind: 'stale';
      artifactId: Artifact['id'];
      baseVersionId: ArtifactVersion['id'];
      currentVersionId: ArtifactVersion['id'];
    }
  | { kind: 'missing-artifact'; artifactId: RevisionProposal['targetArtifactId'] }
  | {
      kind: 'wrong-artifact';
      proposalArtifactId: RevisionProposal['targetArtifactId'];
      suppliedArtifactId: Artifact['id'];
    }
  | {
      kind: 'missing-version';
      role: 'base' | 'current';
      artifactId: Artifact['id'];
      versionId: ArtifactVersion['id'];
    };

export function checkProposalBase(
  proposal: RevisionProposal,
  artifact: Artifact | undefined,
  versions: readonly ArtifactVersion[],
): ProposalBaseCheck {
  if (artifact === undefined) {
    return { kind: 'missing-artifact', artifactId: proposal.targetArtifactId };
  }
  if (artifact.id !== proposal.targetArtifactId) {
    return {
      kind: 'wrong-artifact',
      proposalArtifactId: proposal.targetArtifactId,
      suppliedArtifactId: artifact.id,
    };
  }

  const base = versions.find((version) => version.id === proposal.baseVersionId);
  if (base === undefined || base.artifactId !== artifact.id) {
    return {
      kind: 'missing-version',
      role: 'base',
      artifactId: artifact.id,
      versionId: proposal.baseVersionId,
    };
  }
  const current = versions.find((version) => version.id === artifact.currentVersionId);
  if (current === undefined || current.artifactId !== artifact.id) {
    return {
      kind: 'missing-version',
      role: 'current',
      artifactId: artifact.id,
      versionId: artifact.currentVersionId,
    };
  }
  if (proposal.baseVersionId !== artifact.currentVersionId) {
    return {
      kind: 'stale',
      artifactId: artifact.id,
      baseVersionId: proposal.baseVersionId,
      currentVersionId: artifact.currentVersionId,
    };
  }
  return { kind: 'current', artifactId: artifact.id, versionId: base.id };
}

export interface InvariantIssue {
  code: string;
  path: string;
  message: string;
}

export function validateProposalHunks(
  proposal: RevisionProposal,
  baseVersion: ArtifactVersion | undefined,
): InvariantIssue[] {
  const issues: InvariantIssue[] = [];
  if (baseVersion === undefined) {
    return [
      {
        code: 'proposal-base-version-missing',
        path: `proposals.${proposal.id}.baseVersionId`,
        message: 'The proposal base version does not exist',
      },
    ];
  }
  if (baseVersion.artifactId !== proposal.targetArtifactId) {
    issues.push({
      code: 'proposal-base-artifact-mismatch',
      path: `proposals.${proposal.id}.baseVersionId`,
      message: 'The proposal base version belongs to another artifact',
    });
  }

  let previousEnd = proposal.targetRange.start;
  const ordinals = new Set<number>();
  for (const [index, hunk] of proposal.hunks.entries()) {
    const path = `proposals.${proposal.id}.hunks.${index}`;
    if (
      hunk.projectId !== proposal.projectId ||
      hunk.proposalId !== proposal.id ||
      hunk.targetArtifactId !== proposal.targetArtifactId ||
      hunk.baseVersionId !== proposal.baseVersionId
    ) {
      issues.push({
        code: 'proposal-hunk-ownership-mismatch',
        path,
        message: 'The hunk does not belong to the proposal and its base artifact version',
      });
    }
    if (
      hunk.range.start < proposal.targetRange.start ||
      hunk.range.end > proposal.targetRange.end
    ) {
      issues.push({
        code: 'proposal-hunk-outside-target',
        path: `${path}.range`,
        message: 'The hunk lies outside the proposal target range',
      });
    }
    if (hunk.range.start < previousEnd) {
      issues.push({
        code: 'proposal-hunks-overlap-or-unsorted',
        path: `${path}.range`,
        message: 'Proposal hunks must be sorted and non-overlapping',
      });
    }
    if (ordinals.has(hunk.ordinal)) {
      issues.push({
        code: 'proposal-hunk-ordinal-duplicate',
        path: `${path}.ordinal`,
        message: 'Proposal hunk ordinals must be unique',
      });
    }
    ordinals.add(hunk.ordinal);
    previousEnd = Math.max(previousEnd, hunk.range.end);

    const original = baseVersion.content.slice(hunk.range.start, hunk.range.end);
    if (original !== hunk.originalText) {
      issues.push({
        code: 'proposal-hunk-text-mismatch',
        path: `${path}.originalText`,
        message: 'The hunk original text does not match the base-version slice',
      });
    }
    if (hashContent(hunk.originalText) !== hunk.originalTextHash) {
      issues.push({
        code: 'proposal-hunk-hash-mismatch',
        path: `${path}.originalTextHash`,
        message: 'The hunk original-text hash is invalid',
      });
    }
  }
  return issues;
}

export class InvalidProposalHunksError extends Error {
  readonly code = 'invalid-proposal-hunks' as const;

  constructor(readonly issues: readonly InvariantIssue[]) {
    super(`Cannot apply invalid proposal hunks: ${issues.map((issue) => issue.code).join(', ')}`);
    this.name = 'InvalidProposalHunksError';
  }
}

/** Applies validated, ordered proposal hunks to their immutable base version. */
export function applyRevisionProposal(
  proposal: RevisionProposal,
  baseVersion: ArtifactVersion,
): string {
  const issues = validateProposalHunks(proposal, baseVersion);
  if (issues.length > 0) throw new InvalidProposalHunksError(issues);

  let cursor = 0;
  let result = '';
  for (const hunk of proposal.hunks) {
    result += baseVersion.content.slice(cursor, hunk.range.start);
    result += hunk.replacementMarkdown;
    cursor = hunk.range.end;
  }
  return result + baseVersion.content.slice(cursor);
}

export type ProposalAcceptabilityReason =
  | 'proposal-not-decidable'
  | 'proposal-base-not-current'
  | 'evaluation-missing'
  | 'evaluation-mismatch'
  | 'evaluation-not-passed'
  | 'protected-constraint-failed'
  | 'evaluation-provenance-mismatch'
  | 'proposal-fingerprint-invalid'
  | 'invalid-hunks';

export type ProposalAcceptability =
  | { acceptable: true; base: Extract<ProposalBaseCheck, { kind: 'current' }> }
  | {
      acceptable: false;
      base: ProposalBaseCheck;
      reasons: readonly ProposalAcceptabilityReason[];
      hunkIssues: readonly InvariantIssue[];
    };

export function checkProposalAcceptability(
  proposal: RevisionProposal,
  artifact: Artifact | undefined,
  versions: readonly ArtifactVersion[],
  evaluation: Evaluation | undefined,
): ProposalAcceptability {
  const base = checkProposalBase(proposal, artifact, versions);
  const reasons: ProposalAcceptabilityReason[] = [];
  const unevaluatedMvpProposal =
    proposal.status === 'proposed' && proposal.evaluationId === null && evaluation === undefined;
  const evaluatedProposal = proposal.status === 'ready';
  if (!unevaluatedMvpProposal && !evaluatedProposal) reasons.push('proposal-not-decidable');
  if (base.kind !== 'current') reasons.push('proposal-base-not-current');
  if (computeProposalFingerprint(proposal) !== proposal.fingerprint) {
    reasons.push('proposal-fingerprint-invalid');
  }

  if (evaluatedProposal) {
    if (evaluation === undefined || proposal.evaluationId === null) {
      reasons.push('evaluation-missing');
    } else {
      if (
        evaluation.id !== proposal.evaluationId ||
        evaluation.proposalId !== proposal.id ||
        evaluation.projectId !== proposal.projectId ||
        evaluation.proposalFingerprint !== proposal.fingerprint
      ) {
        reasons.push('evaluation-mismatch');
      }
      if (evaluation.runId !== evaluation.provenance.runId) {
        reasons.push('evaluation-provenance-mismatch');
      }
      if (evaluation.status !== 'passed') reasons.push('evaluation-not-passed');
      if (evaluation.protectedConstraintStatus !== 'passed') {
        reasons.push('protected-constraint-failed');
      }
    }
  }

  const baseVersion =
    base.kind === 'current'
      ? versions.find((version) => version.id === proposal.baseVersionId)
      : undefined;
  const hunkIssues = validateProposalHunks(proposal, baseVersion);
  if (hunkIssues.length > 0) reasons.push('invalid-hunks');

  const uniqueReasons = [...new Set(reasons)];
  if (uniqueReasons.length === 0 && base.kind === 'current') {
    return { acceptable: true, base };
  }
  return { acceptable: false, base, reasons: uniqueReasons, hunkIssues };
}

export interface WritingProjectGraph {
  project: Project;
  artifacts: readonly Artifact[];
  artifactRelations: readonly ArtifactRelation[];
  artifactVersions: readonly ArtifactVersion[];
  conversations: readonly Conversation[];
  messages: readonly Message[];
  agentRuns: readonly AgentRun[];
  toolActivities: readonly ToolActivity[];
  revisionProposals: readonly RevisionProposal[];
  decisions: readonly Decision[];
  projectMemories: readonly ProjectMemory[];
  evaluations: readonly Evaluation[];
}

export type WritingProjectGraphValidation =
  | { valid: true; issues: readonly [] }
  | { valid: false; issues: readonly InvariantIssue[] };

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function validateWritingProjectGraph(
  graph: WritingProjectGraph,
): WritingProjectGraphValidation {
  const issues: InvariantIssue[] = [];
  const artifactById = new Map(graph.artifacts.map((record) => [record.id, record]));
  const versionById = new Map(graph.artifactVersions.map((record) => [record.id, record]));
  const conversationById = new Map(graph.conversations.map((record) => [record.id, record]));
  const messageById = new Map(graph.messages.map((record) => [record.id, record]));
  const runById = new Map(graph.agentRuns.map((record) => [record.id, record]));
  const proposalById = new Map(graph.revisionProposals.map((record) => [record.id, record]));
  const decisionById = new Map(graph.decisions.map((record) => [record.id, record]));
  const memoryById = new Map(graph.projectMemories.map((record) => [record.id, record]));
  const evaluationById = new Map(graph.evaluations.map((record) => [record.id, record]));

  const add = (code: string, path: string, message: string): void => {
    issues.push({ code, path, message });
  };

  const collections: ReadonlyArray<readonly { id: string; projectId?: string }[]> = [
    graph.artifacts,
    graph.artifactRelations,
    graph.artifactVersions,
    graph.conversations,
    graph.messages,
    graph.agentRuns,
    graph.toolActivities,
    graph.revisionProposals,
    graph.decisions,
    graph.projectMemories,
    graph.evaluations,
  ];
  const seenIds = new Set<string>([graph.project.id]);
  for (const collection of collections) {
    for (const record of collection) {
      if (record.projectId !== graph.project.id) {
        add(
          'cross-project-record',
          record.id,
          'Every durable record must belong to the graph project',
        );
      }
      if (seenIds.has(record.id))
        add('duplicate-record-id', record.id, 'Record IDs must be unique');
      seenIds.add(record.id);
    }
  }

  const checkArtifactVersionRef = (artifactId: string, versionId: string, path: string): void => {
    const artifact = artifactById.get(artifactId as Artifact['id']);
    const version = versionById.get(versionId as ArtifactVersion['id']);
    if (artifact === undefined)
      add('artifact-reference-missing', path, 'Referenced artifact is missing');
    if (version === undefined)
      add('version-reference-missing', path, 'Referenced version is missing');
    else if (version.artifactId !== artifactId) {
      add('version-artifact-mismatch', path, 'Referenced version belongs to another artifact');
    }
  };

  const checkCitation = (citation: GroundedCitation, path: string): void => {
    checkArtifactVersionRef(citation.artifact.artifactId, citation.artifact.versionId, path);
    const version = versionById.get(citation.artifact.versionId);
    if (
      version !== undefined &&
      citation.artifact.range !== null &&
      citation.artifact.range.end > version.content.length
    ) {
      add('citation-range-out-of-bounds', path, 'Citation range exceeds its pinned version');
    }
    if (
      version !== undefined &&
      citation.artifact.range !== null &&
      citation.excerpt !== null &&
      citation.artifact.range.end <= version.content.length &&
      version.content.slice(citation.artifact.range.start, citation.artifact.range.end) !==
        citation.excerpt
    ) {
      add('citation-excerpt-mismatch', path, 'Citation excerpt does not match its pinned range');
    }
  };

  const checkProvenance = (provenance: AgentOutputProvenance, path: string): void => {
    const run = runById.get(provenance.runId);
    if (run === undefined) {
      add('provenance-run-missing', path, 'Producing run is missing');
      return;
    }
    if (run.instructionMessageId !== provenance.instructionMessageId) {
      add('provenance-instruction-mismatch', path, 'Provenance instruction differs from its run');
    }
    if (!sameJson(run.model, provenance.model) || !sameJson(run.workflow, provenance.workflow)) {
      add(
        'provenance-execution-mismatch',
        path,
        'Provenance model or workflow differs from its run',
      );
    }
    if (!sameJson(run.sourceManifest, provenance.sources)) {
      add(
        'provenance-source-mismatch',
        path,
        'Provenance sources differ from the bounded run manifest',
      );
    }
    for (const [index, source] of provenance.sources.entries()) {
      checkArtifactVersionRef(
        source.source.artifactId,
        source.source.versionId,
        `${path}.sources.${index}`,
      );
      const version = versionById.get(source.source.versionId);
      if (version !== undefined) {
        const range = source.source.range;
        if (range !== null && range.end > version.content.length) {
          add(
            'source-manifest-range-out-of-bounds',
            `${path}.sources.${index}.source.range`,
            'Source manifest range exceeds its pinned version',
          );
          continue;
        }
        const boundedContent =
          range === null ? version.content : version.content.slice(range.start, range.end);
        if (hashContent(boundedContent) !== source.contentHash) {
          add(
            'source-manifest-hash-mismatch',
            `${path}.sources.${index}.contentHash`,
            'Source manifest hash does not match its pinned content',
          );
        }
      }
    }
  };

  const artifactHistoryContains = (
    artifactId: Artifact['id'],
    currentVersionId: ArtifactVersion['id'],
    expectedAncestorId: ArtifactVersion['id'],
  ): boolean => {
    const visited = new Set<string>();
    let cursor = versionById.get(currentVersionId);
    while (cursor !== undefined && cursor.artifactId === artifactId) {
      if (cursor.id === expectedAncestorId) return true;
      if (visited.has(cursor.id) || cursor.parentVersionId === null) return false;
      visited.add(cursor.id);
      cursor = versionById.get(cursor.parentVersionId);
    }
    return false;
  };

  for (const artifact of graph.artifacts) {
    const current = versionById.get(artifact.currentVersionId);
    if (current === undefined || current.artifactId !== artifact.id) {
      add(
        'artifact-current-version-invalid',
        `artifacts.${artifact.id}.currentVersionId`,
        'Artifact currentVersionId must reference one of its versions',
      );
    }
  }

  for (const version of graph.artifactVersions) {
    if (!artifactById.has(version.artifactId)) {
      add(
        'version-artifact-missing',
        `versions.${version.id}.artifactId`,
        'Version artifact is missing',
      );
    }
    if (hashContent(version.content) !== version.contentHash) {
      add(
        'version-content-hash-invalid',
        `versions.${version.id}.contentHash`,
        'Version content does not match its recorded hash',
      );
    }
    if (version.origin.type === 'proposal-acceptance') {
      const proposal = proposalById.get(version.origin.proposalId);
      const decision = decisionById.get(version.origin.decisionId);
      if (
        proposal === undefined ||
        proposal.status !== 'accepted' ||
        proposal.targetArtifactId !== version.artifactId ||
        proposal.baseVersionId !== version.parentVersionId ||
        proposal.decisionId !== version.origin.decisionId
      ) {
        add(
          'accepted-version-proposal-invalid',
          `versions.${version.id}.origin`,
          'Proposal-acceptance version must extend its accepted proposal base',
        );
      }
      if (
        decision === undefined ||
        decision.status !== 'committed' ||
        decision.decisionType !== 'accept-proposal' ||
        decision.target.type !== 'proposal' ||
        decision.target.proposalId !== version.origin.proposalId ||
        decision.resultVersionId !== version.id
      ) {
        add(
          'accepted-version-decision-invalid',
          `versions.${version.id}.origin`,
          'Proposal-acceptance version must match its committed writer decision',
        );
      }
    }
    if (version.origin.type === 'restore' || version.origin.type === 'undo') {
      const source = versionById.get(version.origin.sourceVersionId);
      const decision = decisionById.get(version.origin.decisionId);
      const expectedDecisionType =
        version.origin.type === 'restore' ? 'restore-version' : 'undo-version';
      if (
        source === undefined ||
        source.artifactId !== version.artifactId ||
        source.content !== version.content ||
        source.contentHash !== version.contentHash
      ) {
        add(
          'restored-version-source-invalid',
          `versions.${version.id}.origin`,
          'Restore and undo versions must reproduce a version of the same artifact',
        );
      }
      if (
        decision === undefined ||
        decision.status !== 'committed' ||
        decision.decisionType !== expectedDecisionType ||
        decision.target.type !== 'artifact-version' ||
        decision.target.artifactId !== version.artifactId ||
        decision.target.sourceVersionId !== version.origin.sourceVersionId ||
        decision.resultVersionId !== version.id
      ) {
        add(
          'restored-version-decision-invalid',
          `versions.${version.id}.origin`,
          'Restore and undo versions must match their committed writer decision',
        );
      }
    }
    if (version.parentVersionId !== null) {
      const parent = versionById.get(version.parentVersionId);
      if (parent === undefined || parent.artifactId !== version.artifactId) {
        add(
          'version-parent-invalid',
          `versions.${version.id}.parentVersionId`,
          'Version parent is invalid',
        );
      } else if (parent.ordinal >= version.ordinal) {
        add(
          'version-ordinal-invalid',
          `versions.${version.id}.ordinal`,
          'Child ordinal must follow parent',
        );
      }
    }
    const ancestry = new Set<string>([version.id]);
    let cursor = version;
    while (cursor.parentVersionId !== null) {
      if (ancestry.has(cursor.parentVersionId)) {
        add(
          'version-cycle',
          `versions.${version.id}.parentVersionId`,
          'Version parents cannot cycle',
        );
        break;
      }
      ancestry.add(cursor.parentVersionId);
      const parent = versionById.get(cursor.parentVersionId);
      if (parent === undefined) break;
      cursor = parent;
    }
  }

  const logicalRelations = new Set<string>();
  for (const relation of graph.artifactRelations) {
    if (!artifactById.has(relation.fromArtifactId) || !artifactById.has(relation.toArtifactId)) {
      add('relation-endpoint-missing', `relations.${relation.id}`, 'Relation endpoints must exist');
    }
    const logicalKey = `${relation.fromArtifactId}:${relation.relation.key}:${relation.toArtifactId}`;
    if (logicalRelations.has(logicalKey)) {
      add(
        'duplicate-logical-relation',
        `relations.${relation.id}`,
        'Duplicate logical artifact relations are not allowed',
      );
    }
    logicalRelations.add(logicalKey);
  }
  for (const message of graph.messages) {
    if (!conversationById.has(message.conversationId)) {
      add(
        'message-conversation-missing',
        `messages.${message.id}.conversationId`,
        'Conversation is missing',
      );
    }
    message.citations.forEach((citation, index) =>
      checkCitation(citation, `messages.${message.id}.citations.${index}`),
    );
    if (message.provenance !== null)
      checkProvenance(message.provenance, `messages.${message.id}.provenance`);
  }
  for (const run of graph.agentRuns) {
    if (!messageById.has(run.instructionMessageId)) {
      add(
        'run-instruction-missing',
        `runs.${run.id}.instructionMessageId`,
        'Instruction message is missing',
      );
    }
    if (run.conversationId !== null && !conversationById.has(run.conversationId)) {
      add(
        'run-conversation-missing',
        `runs.${run.id}.conversationId`,
        'Run conversation is missing',
      );
    }
    run.sourceManifest.forEach((source, index) => {
      checkArtifactVersionRef(
        source.source.artifactId,
        source.source.versionId,
        `runs.${run.id}.sourceManifest.${index}`,
      );
      const version = versionById.get(source.source.versionId);
      if (version !== undefined) {
        const range = source.source.range;
        if (range !== null && range.end > version.content.length) {
          add(
            'source-manifest-range-out-of-bounds',
            `runs.${run.id}.sourceManifest.${index}.source.range`,
            'Source manifest range exceeds its pinned version',
          );
          return;
        }
        const boundedContent =
          range === null ? version.content : version.content.slice(range.start, range.end);
        if (hashContent(boundedContent) !== source.contentHash) {
          add(
            'source-manifest-hash-mismatch',
            `runs.${run.id}.sourceManifest.${index}.contentHash`,
            'Source manifest hash does not match its pinned content',
          );
        }
      }
    });
  }
  for (const activity of graph.toolActivities) {
    if (!runById.has(activity.runId)) {
      add(
        'tool-run-missing',
        `toolActivities.${activity.id}.runId`,
        'Tool activity run is missing',
      );
    }
  }

  for (const proposal of graph.revisionProposals) {
    const artifact = artifactById.get(proposal.targetArtifactId);
    const base = versionById.get(proposal.baseVersionId);
    if (artifact === undefined) {
      add(
        'proposal-artifact-missing',
        `proposals.${proposal.id}.targetArtifactId`,
        'Target artifact is missing',
      );
    }
    if (computeProposalFingerprint(proposal) !== proposal.fingerprint) {
      add(
        'proposal-fingerprint-invalid',
        `proposals.${proposal.id}.fingerprint`,
        'Proposal fingerprint does not cover its acceptance-relevant content',
      );
    }
    const proposalHunkIssues = validateProposalHunks(proposal, base);
    issues.push(...proposalHunkIssues);
    proposal.citations.forEach((citation, index) =>
      checkCitation(citation, `proposals.${proposal.id}.citations.${index}`),
    );
    checkProvenance(proposal.provenance, `proposals.${proposal.id}.provenance`);

    const evaluation =
      proposal.evaluationId === null ? undefined : evaluationById.get(proposal.evaluationId);
    if (proposal.evaluationId !== null && evaluation === undefined) {
      add(
        'proposal-evaluation-missing',
        `proposals.${proposal.id}.evaluationId`,
        'Evaluation is missing',
      );
    }
    if (evaluation !== undefined) {
      if (
        evaluation.proposalId !== proposal.id ||
        evaluation.proposalFingerprint !== proposal.fingerprint
      ) {
        add(
          'proposal-evaluation-mismatch',
          `proposals.${proposal.id}.evaluationId`,
          'Evaluation does not match proposal fingerprint',
        );
      }
      if (
        proposal.status === 'ready' &&
        (evaluation.status !== 'passed' || evaluation.protectedConstraintStatus !== 'passed')
      ) {
        add(
          'ready-proposal-evaluation-invalid',
          `proposals.${proposal.id}.status`,
          'Ready proposal requires a passing evaluation',
        );
      }
      if (
        proposal.status === 'blocked' &&
        evaluation.status === 'passed' &&
        evaluation.protectedConstraintStatus === 'passed'
      ) {
        add(
          'blocked-proposal-evaluation-invalid',
          `proposals.${proposal.id}.status`,
          'Blocked proposal must have a non-passing evaluation',
        );
      }
    }

    if (proposal.decisionId !== null) {
      const decision = decisionById.get(proposal.decisionId);
      const expectedType = proposal.status === 'accepted' ? 'accept-proposal' : 'reject-proposal';
      if (
        decision === undefined ||
        decision.status !== 'committed' ||
        decision.decisionType !== expectedType ||
        decision.target.type !== 'proposal' ||
        decision.target.proposalId !== proposal.id
      ) {
        add(
          'proposal-decision-mismatch',
          `proposals.${proposal.id}.decisionId`,
          'Recorded proposal decision is inconsistent',
        );
      }
      if (
        proposal.status === 'accepted' &&
        artifact !== undefined &&
        decision !== undefined &&
        decision.resultVersionId !== null
      ) {
        const resultVersion = versionById.get(decision.resultVersionId);
        if (
          resultVersion === undefined ||
          base === undefined ||
          resultVersion.artifactId !== proposal.targetArtifactId ||
          resultVersion.parentVersionId !== proposal.baseVersionId
        ) {
          add(
            'accepted-proposal-result-invalid',
            `proposals.${proposal.id}.decisionId`,
            'Accepted proposal must create one child version on its target artifact',
          );
        } else if (
          proposalHunkIssues.length === 0 &&
          (applyRevisionProposal(proposal, base) !== resultVersion.content ||
            hashContent(resultVersion.content) !== resultVersion.contentHash)
        ) {
          add(
            'accepted-proposal-result-content-invalid',
            `proposals.${proposal.id}.decisionId`,
            'Accepted result content must exactly apply the evaluated proposal hunks',
          );
        } else if (
          !artifactHistoryContains(artifact.id, artifact.currentVersionId, resultVersion.id)
        ) {
          add(
            'accepted-proposal-result-not-in-history',
            `proposals.${proposal.id}.decisionId`,
            'Accepted result version must remain in the artifact current history',
          );
        }
      }
    }
    if (
      proposal.status === 'rejected' &&
      graph.artifactVersions.some(
        (version) =>
          version.origin.type === 'proposal-acceptance' &&
          version.origin.proposalId === proposal.id,
      )
    ) {
      add(
        'rejected-proposal-created-version',
        `proposals.${proposal.id}.status`,
        'A rejected proposal cannot create an artifact version',
      );
    }
    if (
      proposal.supersededByProposalId !== null &&
      !proposalById.has(proposal.supersededByProposalId)
    ) {
      add(
        'replacement-proposal-missing',
        `proposals.${proposal.id}.supersededByProposalId`,
        'Replacement proposal is missing',
      );
    }
  }

  for (const evaluation of graph.evaluations) {
    if (!proposalById.has(evaluation.proposalId)) {
      add(
        'evaluation-proposal-missing',
        `evaluations.${evaluation.id}.proposalId`,
        'Evaluated proposal is missing',
      );
    }
    if (!runById.has(evaluation.runId)) {
      add(
        'evaluation-run-missing',
        `evaluations.${evaluation.id}.runId`,
        'Evaluation run is missing',
      );
    }
    if (evaluation.runId !== evaluation.provenance.runId) {
      add(
        'evaluation-provenance-run-mismatch',
        `evaluations.${evaluation.id}.provenance.runId`,
        'Evaluation runId must match its provenance runId',
      );
    }
    checkProvenance(evaluation.provenance, `evaluations.${evaluation.id}.provenance`);
  }

  for (const decision of graph.decisions) {
    if (decision.target.type === 'proposal' && !proposalById.has(decision.target.proposalId)) {
      add(
        'decision-proposal-missing',
        `decisions.${decision.id}.target`,
        'Decision proposal is missing',
      );
    }
    if (decision.target.type === 'artifact-version') {
      checkArtifactVersionRef(
        decision.target.artifactId,
        decision.target.sourceVersionId,
        `decisions.${decision.id}.target`,
      );
    }
    if (decision.target.type === 'project-memory' && !memoryById.has(decision.target.memoryId)) {
      add(
        'decision-memory-missing',
        `decisions.${decision.id}.target`,
        'Decision memory is missing',
      );
    }
    if (decision.resultVersionId !== null) {
      const result = versionById.get(decision.resultVersionId);
      if (result === undefined) {
        add(
          'decision-result-version-missing',
          `decisions.${decision.id}.resultVersionId`,
          'Result version is missing',
        );
      } else if (decision.decisionType === 'accept-proposal') {
        const proposalId =
          decision.target.type === 'proposal' ? decision.target.proposalId : undefined;
        if (
          result.origin.type !== 'proposal-acceptance' ||
          result.origin.decisionId !== decision.id ||
          result.origin.proposalId !== proposalId
        ) {
          add(
            'accepted-version-provenance-invalid',
            `decisions.${decision.id}.resultVersionId`,
            'Accepted version provenance is inconsistent',
          );
        }
      } else if (
        decision.decisionType === 'restore-version' ||
        decision.decisionType === 'undo-version'
      ) {
        const expectedOrigin = decision.decisionType === 'restore-version' ? 'restore' : 'undo';
        if (
          decision.target.type !== 'artifact-version' ||
          result.origin.type !== expectedOrigin ||
          result.origin.decisionId !== decision.id ||
          result.origin.sourceVersionId !== decision.target.sourceVersionId ||
          result.artifactId !== decision.target.artifactId ||
          !artifactHistoryContains(
            result.artifactId,
            artifactById.get(result.artifactId)?.currentVersionId ?? result.id,
            result.id,
          )
        ) {
          add(
            'restored-version-provenance-invalid',
            `decisions.${decision.id}.resultVersionId`,
            'Restore and undo result provenance is inconsistent',
          );
        }
      }
    }
  }

  for (const memory of graph.projectMemories) {
    if (memory.scope.type === 'artifact' && !artifactById.has(memory.scope.artifactId)) {
      add(
        'memory-scope-artifact-missing',
        `memories.${memory.id}.scope`,
        'Memory scope artifact is missing',
      );
    }
    if (memory.scope.type === 'range') {
      checkArtifactVersionRef(
        memory.scope.artifact.artifactId,
        memory.scope.artifact.versionId,
        `memories.${memory.id}.scope`,
      );
    }
    if (memory.source.type === 'message' && !messageById.has(memory.source.messageId)) {
      add(
        'memory-source-message-missing',
        `memories.${memory.id}.source`,
        'Memory source message is missing',
      );
    }
    if (memory.source.type === 'decision' && !decisionById.has(memory.source.decisionId)) {
      add(
        'memory-source-decision-missing',
        `memories.${memory.id}.source`,
        'Memory source decision is missing',
      );
    }
    if (memory.source.type === 'proposal-feedback') {
      if (
        !proposalById.has(memory.source.proposalId) ||
        !decisionById.has(memory.source.decisionId)
      ) {
        add(
          'memory-feedback-source-missing',
          `memories.${memory.id}.source`,
          'Memory feedback provenance is missing',
        );
      }
    }
    if (memory.confirmationDecisionId !== null) {
      const decision = decisionById.get(memory.confirmationDecisionId);
      if (
        decision === undefined ||
        decision.status !== 'committed' ||
        decision.decisionType !== 'confirm-memory' ||
        decision.target.type !== 'project-memory' ||
        decision.target.memoryId !== memory.id
      ) {
        add(
          'memory-confirmation-invalid',
          `memories.${memory.id}.confirmationDecisionId`,
          'Memory confirmation must be an explicit committed writer decision',
        );
      }
    }
  }

  return issues.length === 0 ? { valid: true, issues: [] } : { valid: false, issues };
}

export class UnsupportedSchemaVersionError extends Error {
  readonly code = 'unsupported-schema-version' as const;

  constructor(readonly schemaVersion: unknown) {
    super(`Unsupported Writing Project schema version: ${String(schemaVersion)}`);
    this.name = 'UnsupportedSchemaVersionError';
  }
}

export function parseWritingProjectRecord(input: unknown): WritingProjectRecord {
  if (
    typeof input === 'object' &&
    input !== null &&
    'schemaVersion' in input &&
    (input as { schemaVersion?: unknown }).schemaVersion !== CURRENT_SCHEMA_VERSION
  ) {
    throw new UnsupportedSchemaVersionError((input as { schemaVersion?: unknown }).schemaVersion);
  }
  return WritingProjectRecordSchema.parse(input);
}

export function safeParseWritingProjectRecord(
  input: unknown,
):
  | { success: true; data: WritingProjectRecord }
  | { success: false; error: z.ZodError | UnsupportedSchemaVersionError } {
  try {
    return { success: true, data: parseWritingProjectRecord(input) };
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof UnsupportedSchemaVersionError) {
      return { success: false, error };
    }
    throw error;
  }
}
