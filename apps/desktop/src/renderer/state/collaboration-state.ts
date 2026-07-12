import type { AgentRunError, RunAgentResult } from '../../contracts/collaboration.js';

export type CompletedAgentRunValue = Extract<RunAgentResult, { ok: true }>['value'];
export type CollaborationFailureReason = AgentRunError['code'] | 'UNEXPECTED_FAILURE';

export interface CompletedCollaborationResult {
  readonly instruction: string;
  readonly value: CompletedAgentRunValue;
}

export type CollaborationRunState =
  | { readonly status: 'idle' }
  | {
      readonly cancellationRequested: boolean;
      readonly requestToken: number;
      readonly status: 'working';
      readonly submittedInstruction: string;
    }
  | { readonly status: 'completed' }
  | { readonly status: 'cancelled' }
  | {
      readonly reason: CollaborationFailureReason;
      readonly retryable: boolean;
      readonly status: 'failed';
    };

export interface CollaborationState {
  readonly instruction: string;
  readonly lastCompleted?: CompletedCollaborationResult;
  readonly run: CollaborationRunState;
}

export type CollaborationAction =
  | { readonly instruction: string; readonly type: 'collaboration-instruction-changed' }
  | {
      readonly requestToken: number;
      readonly submittedInstruction: string;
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
  | { readonly type: 'collaboration-cleared' };

export const INITIAL_COLLABORATION_STATE: CollaborationState = {
  instruction: '',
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
          value: action.value,
        },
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
  }
}

export function canStartCollaborationRun(state: CollaborationState): boolean {
  return state.run.status !== 'working' && state.instruction.trim().length > 0;
}
