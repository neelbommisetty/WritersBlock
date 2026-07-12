import type {
  AgentRunError,
  CollaborationMode,
  RunAgentResult,
  DecideProposalResult,
} from '../../contracts/collaboration.js';

export type CompletedAgentRunValue = Extract<RunAgentResult, { ok: true }>['value'];
export type CollaborationFailureReason = AgentRunError['code'] | 'UNEXPECTED_FAILURE';

export interface CompletedCollaborationResult {
  readonly instruction: string;
  readonly mode: CollaborationMode;
  readonly value: CompletedAgentRunValue;
}

export type CollaborationRunState =
  | { readonly status: 'idle' }
  | {
      readonly cancellationRequested: boolean;
      readonly requestToken: number;
      readonly status: 'working';
      readonly submittedInstruction: string;
      readonly submittedMode: CollaborationMode;
    }
  | { readonly status: 'completed' }
  | { readonly status: 'cancelled' }
  | {
      readonly reason: CollaborationFailureReason;
      readonly retryable: boolean;
      readonly status: 'failed';
    };

export interface CollaborationState {
  readonly decision?: ProposalDecisionState;
  readonly instruction: string;
  readonly lastCompleted?: CompletedCollaborationResult;
  readonly mode: CollaborationMode;
  readonly run: CollaborationRunState;
}

export type ProposalDecisionFailureReason =
  | Extract<DecideProposalResult, { ok: false }>['error']['code']
  | 'REFRESH_FAILED'
  | 'UNEXPECTED_FAILURE';
export type ProposalDecisionState =
  | { readonly status: 'idle' }
  | {
      readonly action: 'accept' | 'reject';
      readonly requestToken: number;
      readonly status: 'deciding';
    }
  | {
      readonly action: 'accept' | 'reject';
      readonly outcome: 'already-applied' | 'applied';
      readonly status: 'decided';
    }
  | {
      readonly action: 'accept' | 'reject';
      readonly reason: ProposalDecisionFailureReason;
      readonly requestToken: number;
      readonly retryable: boolean;
      readonly status: 'failed';
    };

export type CollaborationAction =
  | { readonly instruction: string; readonly type: 'collaboration-instruction-changed' }
  | { readonly mode: CollaborationMode; readonly type: 'collaboration-mode-changed' }
  | {
      readonly requestToken: number;
      readonly submittedInstruction: string;
      readonly submittedMode: CollaborationMode;
      readonly type: 'collaboration-run-started';
    }
  | { readonly requestToken: number; readonly type: 'collaboration-cancellation-requested' }
  | {
      readonly requestToken: number;
      readonly type: 'collaboration-run-succeeded';
      readonly value: CompletedAgentRunValue;
    }
  | { readonly requestToken: number; readonly type: 'collaboration-run-cancelled' }
  | {
      readonly reason: CollaborationFailureReason;
      readonly requestToken: number;
      readonly retryable: boolean;
      readonly type: 'collaboration-run-failed';
    }
  | { readonly type: 'collaboration-cleared' }
  | { readonly type: 'stale-proposal-dismissed' }
  | {
      readonly action: 'accept' | 'reject';
      readonly requestToken: number;
      readonly type: 'proposal-decision-started';
    }
  | {
      readonly action: 'accept' | 'reject';
      readonly outcome: 'already-applied' | 'applied';
      readonly requestToken: number;
      readonly type: 'proposal-decision-succeeded';
    }
  | {
      readonly action: 'accept' | 'reject';
      readonly reason: ProposalDecisionFailureReason;
      readonly requestToken: number;
      readonly retryable: boolean;
      readonly type: 'proposal-decision-failed';
    };

export const INITIAL_COLLABORATION_STATE: CollaborationState = {
  decision: { status: 'idle' },
  instruction: '',
  mode: 'ask',
  run: { status: 'idle' },
};

function acceptsRequestToken(state: CollaborationState, requestToken: number): boolean {
  return state.run.status === 'working' && state.run.requestToken === requestToken;
}

export function collaborationReducer(
  state: CollaborationState,
  action: CollaborationAction,
): CollaborationState {
  switch (action.type) {
    case 'collaboration-instruction-changed':
      if (state.run.status === 'working' || action.instruction === state.instruction) return state;
      return { ...state, instruction: action.instruction };
    case 'collaboration-mode-changed':
      if (state.run.status === 'working' || action.mode === state.mode) return state;
      return { ...state, mode: action.mode };
    case 'collaboration-run-started':
      if (state.run.status === 'working' || action.submittedInstruction.trim().length === 0) {
        return state;
      }
      return {
        ...state,
        run: {
          cancellationRequested: false,
          requestToken: action.requestToken,
          status: 'working',
          submittedInstruction: action.submittedInstruction,
          submittedMode: action.submittedMode,
        },
      };
    case 'collaboration-cancellation-requested':
      if (
        !acceptsRequestToken(state, action.requestToken) ||
        state.run.status !== 'working' ||
        state.run.cancellationRequested
      ) {
        return state;
      }
      return { ...state, run: { ...state.run, cancellationRequested: true } };
    case 'collaboration-run-succeeded':
      if (!acceptsRequestToken(state, action.requestToken) || state.run.status !== 'working') {
        return state;
      }
      return {
        ...state,
        lastCompleted: {
          instruction: state.run.submittedInstruction,
          mode: state.run.submittedMode,
          value: action.value,
        },
        decision: action.value.kind === 'proposal' ? { status: 'idle' } : state.decision,
        run: { status: 'completed' },
      };
    case 'collaboration-run-cancelled':
      if (!acceptsRequestToken(state, action.requestToken)) return state;
      return { ...state, run: { status: 'cancelled' } };
    case 'collaboration-run-failed':
      if (!acceptsRequestToken(state, action.requestToken)) return state;
      return {
        ...state,
        run: { reason: action.reason, retryable: action.retryable, status: 'failed' },
      };
    case 'collaboration-cleared':
      return INITIAL_COLLABORATION_STATE;
    case 'stale-proposal-dismissed':
      return state.lastCompleted?.value.kind === 'proposal'
        ? { ...state, decision: { status: 'idle' }, lastCompleted: undefined }
        : state;
    case 'proposal-decision-started':
      if (state.decision?.status === 'deciding' || state.lastCompleted?.value.kind !== 'proposal')
        return state;
      return {
        ...state,
        decision: { action: action.action, requestToken: action.requestToken, status: 'deciding' },
      };
    case 'proposal-decision-succeeded':
      if (
        state.decision?.status !== 'deciding' ||
        state.decision.requestToken !== action.requestToken ||
        state.decision.action !== action.action
      )
        return state;
      return {
        ...state,
        decision: { action: action.action, outcome: action.outcome, status: 'decided' },
      };
    case 'proposal-decision-failed':
      if (
        state.decision?.status !== 'deciding' ||
        state.decision.requestToken !== action.requestToken ||
        state.decision.action !== action.action
      )
        return state;
      return {
        ...state,
        decision: {
          action: action.action,
          reason: action.reason,
          requestToken: action.requestToken,
          retryable: action.retryable,
          status: 'failed',
        },
      };
  }
}

export function canStartCollaborationRun(state: CollaborationState): boolean {
  return state.run.status !== 'working' && state.instruction.trim().length > 0;
}
