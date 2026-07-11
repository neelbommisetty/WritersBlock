import type { DesktopError } from '../../contracts/desktop-api.js';

export const WORKSPACE_SPACES = ['project', 'work', 'collaboration'] as const;

export type WorkspaceSpace = (typeof WORKSPACE_SPACES)[number];
export type HealthFailureReason = DesktopError['code'] | 'LIFECYCLE_CLOSING' | 'UNEXPECTED_FAILURE';

export type DesktopHealthState =
  | { readonly requestToken: number; readonly status: 'idle' }
  | { readonly requestToken: number; readonly status: 'checking' }
  | {
      readonly appVersion: string;
      readonly requestToken: number;
      readonly status: 'healthy';
    }
  | {
      readonly reason: HealthFailureReason;
      readonly requestToken: number;
      readonly status: 'unavailable';
    };

export interface WorkspaceState {
  readonly health: DesktopHealthState;
  readonly selectedSpace: WorkspaceSpace;
}

export type WorkspaceAction =
  | { readonly space: WorkspaceSpace; readonly type: 'space-selected' }
  | { readonly requestToken: number; readonly type: 'health-check-started' }
  | {
      readonly appVersion: string;
      readonly requestToken: number;
      readonly type: 'health-check-succeeded';
    }
  | {
      readonly reason: HealthFailureReason;
      readonly requestToken: number;
      readonly type: 'health-check-failed';
    }
  | {
      readonly reason: HealthFailureReason;
      readonly requestToken: number;
      readonly type: 'health-invalidated';
    };

export const INITIAL_WORKSPACE_STATE: WorkspaceState = Object.freeze({
  health: Object.freeze({ requestToken: 0, status: 'idle' }),
  selectedSpace: 'project',
});

function isValidNewerToken(currentToken: number, candidateToken: number): boolean {
  return Number.isSafeInteger(candidateToken) && candidateToken > currentToken;
}

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'space-selected':
      if (action.space === state.selectedSpace) return state;
      return { ...state, selectedSpace: action.space };
    case 'health-check-started':
      if (!isValidNewerToken(state.health.requestToken, action.requestToken)) return state;
      return {
        ...state,
        health: { requestToken: action.requestToken, status: 'checking' },
      };
    case 'health-check-succeeded':
      if (state.health.status !== 'checking' || action.requestToken !== state.health.requestToken) {
        return state;
      }
      return {
        ...state,
        health: {
          appVersion: action.appVersion,
          requestToken: action.requestToken,
          status: 'healthy',
        },
      };
    case 'health-check-failed':
      if (state.health.status !== 'checking' || action.requestToken !== state.health.requestToken) {
        return state;
      }
      return {
        ...state,
        health: {
          reason: action.reason,
          requestToken: action.requestToken,
          status: 'unavailable',
        },
      };
    case 'health-invalidated':
      if (!isValidNewerToken(state.health.requestToken, action.requestToken)) return state;
      return {
        ...state,
        health: {
          reason: action.reason,
          requestToken: action.requestToken,
          status: 'unavailable',
        },
      };
  }
}
