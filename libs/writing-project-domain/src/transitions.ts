import type {
  AgentRun,
  AgentRunStatus,
  Artifact,
  ArtifactVersion,
  Decision,
  DecisionStatus,
  Evaluation,
  EvaluationStatus,
  RevisionProposal,
  RevisionProposalStatus,
  SafeError,
  Timestamp,
} from './schemas.js';
import {
  AgentRunSchema,
  DecisionSchema,
  EvaluationSchema,
  RevisionProposalSchema,
} from './schemas.js';
import type { ArtifactVersionId, DecisionId, RevisionProposalId } from './ids.js';
import { computeProposalFingerprint } from './hashing.js';
import { checkProposalAcceptability, type ProposalAcceptability } from './invariants.js';

export type TransitionEntity = 'agent-run' | 'revision-proposal' | 'decision' | 'evaluation';

export class InvalidStateTransitionError extends Error {
  readonly code = 'invalid-state-transition' as const;

  constructor(
    readonly entity: TransitionEntity,
    readonly from: string,
    readonly to: string,
  ) {
    super(`Cannot transition ${entity} from ${from} to ${to}`);
    this.name = 'InvalidStateTransitionError';
  }
}

const AGENT_RUN_TRANSITIONS = {
  queued: ['running', 'cancelled'],
  running: ['cancel-requested', 'succeeded', 'failed', 'cancelled'],
  'cancel-requested': ['succeeded', 'failed', 'cancelled'],
  succeeded: [],
  failed: [],
  cancelled: [],
} as const satisfies Record<AgentRunStatus, readonly AgentRunStatus[]>;

const PROPOSAL_TRANSITIONS = {
  proposed: ['ready', 'blocked', 'rejected', 'stale', 'superseded'],
  ready: ['rejected', 'stale', 'superseded'],
  blocked: ['rejected', 'stale', 'superseded'],
  accepted: [],
  rejected: [],
  stale: [],
  superseded: [],
} as const satisfies Record<RevisionProposalStatus, readonly RevisionProposalStatus[]>;

const DECISION_TRANSITIONS = {
  pending: ['committed', 'aborted'],
  committed: [],
  aborted: [],
} as const satisfies Record<DecisionStatus, readonly DecisionStatus[]>;

const EVALUATION_TRANSITIONS = {
  pending: ['running', 'cancelled'],
  running: ['passed', 'failed', 'errored', 'cancelled'],
  passed: [],
  failed: [],
  errored: [],
  cancelled: [],
} as const satisfies Record<EvaluationStatus, readonly EvaluationStatus[]>;

function assertTransition<TStatus extends string>(
  entity: TransitionEntity,
  table: Record<TStatus, readonly TStatus[]>,
  from: TStatus,
  to: TStatus,
): void {
  if (!table[from].includes(to)) {
    throw new InvalidStateTransitionError(entity, from, to);
  }
}

export interface AgentRunTransitionOptions {
  error?: SafeError;
}

export function transitionAgentRun(
  run: AgentRun,
  status: AgentRunStatus,
  at: Timestamp,
  options: AgentRunTransitionOptions = {},
): AgentRun {
  assertTransition('agent-run', AGENT_RUN_TRANSITIONS, run.status, status);

  const startedAt = status === 'running' ? at : run.startedAt;
  const completedAt = ['succeeded', 'failed', 'cancelled'].includes(status) ? at : null;
  const error = status === 'failed' ? (options.error ?? null) : null;

  return AgentRunSchema.parse({
    ...run,
    status,
    updatedAt: at,
    startedAt,
    completedAt,
    error,
  });
}

export interface ProposalTransitionOptions {
  decisionId?: DecisionId;
  supersededByProposalId?: RevisionProposalId;
}

export class ProposalAcceptanceError extends Error {
  readonly code = 'proposal-not-acceptable' as const;

  constructor(readonly result: Exclude<ProposalAcceptability, { acceptable: true }>) {
    super(`Proposal cannot be accepted: ${result.reasons.join(', ')}`);
    this.name = 'ProposalAcceptanceError';
  }
}

export class InvalidAcceptanceDecisionError extends Error {
  readonly code = 'invalid-acceptance-decision' as const;

  constructor() {
    super('Proposal acceptance requires its pending explicit writer decision');
    this.name = 'InvalidAcceptanceDecisionError';
  }
}

export class InvalidRejectionDecisionError extends Error {
  readonly code = 'invalid-rejection-decision' as const;

  constructor() {
    super('Proposal rejection requires its pending explicit writer decision');
    this.name = 'InvalidRejectionDecisionError';
  }
}

export class InvalidProposalEvaluationError extends Error {
  readonly code = 'invalid-proposal-evaluation' as const;

  constructor(readonly reasons: readonly string[]) {
    super(`Proposal evaluation cannot complete: ${reasons.join(', ')}`);
    this.name = 'InvalidProposalEvaluationError';
  }
}

export function completeRevisionProposalEvaluation(
  proposal: RevisionProposal,
  evaluation: Evaluation,
  status: 'ready' | 'blocked',
  at: Timestamp,
): RevisionProposal {
  assertTransition('revision-proposal', PROPOSAL_TRANSITIONS, proposal.status, status);

  const reasons: string[] = [];
  if (computeProposalFingerprint(proposal) !== proposal.fingerprint) {
    reasons.push('proposal-fingerprint-invalid');
  }
  if (
    evaluation.proposalId !== proposal.id ||
    evaluation.projectId !== proposal.projectId ||
    evaluation.proposalFingerprint !== proposal.fingerprint
  ) {
    reasons.push('evaluation-mismatch');
  }
  if (evaluation.runId !== evaluation.provenance.runId) {
    reasons.push('evaluation-provenance-mismatch');
  }
  if (
    status === 'ready' &&
    (evaluation.status !== 'passed' || evaluation.protectedConstraintStatus !== 'passed')
  ) {
    reasons.push('ready-requires-passing-evaluation');
  }
  if (status === 'blocked' && evaluation.status !== 'failed') {
    reasons.push('blocked-requires-failed-evaluation');
  }
  if (reasons.length > 0) throw new InvalidProposalEvaluationError(reasons);

  return RevisionProposalSchema.parse({
    ...proposal,
    status,
    evaluationId: evaluation.id,
    updatedAt: at,
  });
}

export function acceptRevisionProposal(
  proposal: RevisionProposal,
  artifact: Artifact | undefined,
  versions: readonly ArtifactVersion[],
  evaluation: Evaluation | undefined,
  decision: Decision,
  at: Timestamp,
): RevisionProposal {
  const result = checkProposalAcceptability(proposal, artifact, versions, evaluation);
  if (!result.acceptable) {
    throw new ProposalAcceptanceError(result);
  }
  if (
    decision.status !== 'pending' ||
    decision.projectId !== proposal.projectId ||
    decision.decisionType !== 'accept-proposal' ||
    decision.target.type !== 'proposal' ||
    decision.target.proposalId !== proposal.id
  ) {
    throw new InvalidAcceptanceDecisionError();
  }

  return RevisionProposalSchema.parse({
    ...proposal,
    status: 'accepted',
    decisionId: decision.id,
    updatedAt: at,
  });
}

export function rejectRevisionProposal(
  proposal: RevisionProposal,
  decision: Decision,
  at: Timestamp,
): RevisionProposal {
  assertTransition('revision-proposal', PROPOSAL_TRANSITIONS, proposal.status, 'rejected');
  if (
    decision.status !== 'pending' ||
    decision.projectId !== proposal.projectId ||
    decision.decisionType !== 'reject-proposal' ||
    decision.target.type !== 'proposal' ||
    decision.target.proposalId !== proposal.id
  ) {
    throw new InvalidRejectionDecisionError();
  }

  return RevisionProposalSchema.parse({
    ...proposal,
    status: 'rejected',
    decisionId: decision.id,
    updatedAt: at,
  });
}

export function transitionRevisionProposal(
  proposal: RevisionProposal,
  status: RevisionProposalStatus,
  at: Timestamp,
  options: ProposalTransitionOptions = {},
): RevisionProposal {
  if (
    status === 'ready' ||
    status === 'blocked' ||
    status === 'accepted' ||
    status === 'rejected'
  ) {
    throw new InvalidStateTransitionError('revision-proposal', proposal.status, status);
  }
  assertTransition('revision-proposal', PROPOSAL_TRANSITIONS, proposal.status, status);

  return RevisionProposalSchema.parse({
    ...proposal,
    status,
    updatedAt: at,
    evaluationId: proposal.evaluationId,
    decisionId: null,
    supersededByProposalId:
      status === 'superseded'
        ? (options.supersededByProposalId ?? proposal.supersededByProposalId)
        : null,
  });
}

export interface DecisionTransitionOptions {
  resultVersionId?: ArtifactVersionId;
}

export function transitionDecision(
  decision: Decision,
  status: DecisionStatus,
  at: Timestamp,
  options: DecisionTransitionOptions = {},
): Decision {
  assertTransition('decision', DECISION_TRANSITIONS, decision.status, status);

  return DecisionSchema.parse({
    ...decision,
    status,
    updatedAt: at,
    resultVersionId: status === 'committed' ? (options.resultVersionId ?? null) : null,
  });
}

export interface EvaluationTransitionOptions {
  protectedConstraintStatus?: Evaluation['protectedConstraintStatus'];
  error?: SafeError;
}

export function transitionEvaluation(
  evaluation: Evaluation,
  status: EvaluationStatus,
  at: Timestamp,
  options: EvaluationTransitionOptions = {},
): Evaluation {
  assertTransition('evaluation', EVALUATION_TRANSITIONS, evaluation.status, status);

  const terminal = ['passed', 'failed', 'errored', 'cancelled'].includes(status);
  return EvaluationSchema.parse({
    ...evaluation,
    status,
    updatedAt: at,
    startedAt: status === 'running' ? at : evaluation.startedAt,
    completedAt: terminal ? at : null,
    protectedConstraintStatus:
      options.protectedConstraintStatus ?? evaluation.protectedConstraintStatus,
    error: status === 'errored' ? (options.error ?? null) : null,
  });
}

export const STATE_TRANSITIONS = {
  agentRun: AGENT_RUN_TRANSITIONS,
  proposal: PROPOSAL_TRANSITIONS,
  decision: DECISION_TRANSITIONS,
  evaluation: EVALUATION_TRANSITIONS,
} as const;
