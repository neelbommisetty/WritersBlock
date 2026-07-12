import type {
  ArtifactHistoryError,
  ArtifactVersionSummary,
} from '../../contracts/artifact-history.js';
import type { ArtifactSnapshot } from '../../contracts/artifact-workspace.js';

export type ArtifactHistoryFailureReason =
  | ArtifactHistoryError['code']
  | 'REFRESH_FAILED'
  | 'UNEXPECTED_FAILURE';

export type ArtifactHistoryRestoreState =
  | { readonly status: 'idle' }
  | {
      readonly requestToken: number;
      readonly sourceVersionId: ArtifactVersionSummary['versionId'];
      readonly status: 'restoring';
    }
  | { readonly message: string; readonly status: 'restored' }
  | {
      readonly reason: ArtifactHistoryFailureReason;
      readonly retryable: boolean;
      readonly status: 'failed';
    };

export type ArtifactHistoryState =
  | { readonly status: 'idle' }
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly currentVersionId: ArtifactSnapshot['versionId'];
      readonly projectId: ArtifactSnapshot['projectId'];
      readonly requestToken: number;
      readonly status: 'loading';
    }
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly currentVersionId: ArtifactSnapshot['versionId'];
      readonly projectId: ArtifactSnapshot['projectId'];
      readonly restore: ArtifactHistoryRestoreState;
      readonly status: 'ready';
      readonly truncated: boolean;
      readonly versions: readonly ArtifactVersionSummary[];
    }
  | { readonly reason: ArtifactHistoryFailureReason; readonly status: 'failed' };

export type ArtifactHistoryAction =
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly currentVersionId: ArtifactSnapshot['versionId'];
      readonly projectId: ArtifactSnapshot['projectId'];
      readonly requestToken: number;
      readonly type: 'artifact-history-load-started';
    }
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly currentVersionId: ArtifactSnapshot['versionId'];
      readonly projectId: ArtifactSnapshot['projectId'];
      readonly requestToken: number;
      readonly restoredMessage?: string;
      readonly truncated: boolean;
      readonly type: 'artifact-history-load-succeeded';
      readonly versions: readonly ArtifactVersionSummary[];
    }
  | {
      readonly reason: ArtifactHistoryFailureReason;
      readonly requestToken: number;
      readonly type: 'artifact-history-load-failed';
    }
  | {
      readonly requestToken: number;
      readonly sourceVersionId: ArtifactVersionSummary['versionId'];
      readonly type: 'artifact-history-restore-started';
    }
  | {
      readonly message: string;
      readonly requestToken: number;
      readonly type: 'artifact-history-restore-succeeded';
    }
  | {
      readonly reason: ArtifactHistoryFailureReason;
      readonly requestToken: number;
      readonly retryable: boolean;
      readonly type: 'artifact-history-restore-failed';
    }
  | { readonly type: 'artifact-history-cleared' };

export const INITIAL_ARTIFACT_HISTORY_STATE: ArtifactHistoryState = { status: 'idle' };

export function artifactHistoryReducer(
  state: ArtifactHistoryState,
  action: ArtifactHistoryAction,
): ArtifactHistoryState {
  switch (action.type) {
    case 'artifact-history-load-started':
      return { ...action, status: 'loading' };
    case 'artifact-history-load-succeeded':
      if (state.status !== 'loading' || state.requestToken !== action.requestToken) return state;
      return {
        artifactId: action.artifactId,
        currentVersionId: action.currentVersionId,
        projectId: action.projectId,
        restore:
          action.restoredMessage === undefined
            ? { status: 'idle' }
            : { message: action.restoredMessage, status: 'restored' },
        status: 'ready',
        truncated: action.truncated,
        versions: action.versions,
      };
    case 'artifact-history-load-failed':
      if (state.status !== 'loading' || state.requestToken !== action.requestToken) return state;
      return { reason: action.reason, status: 'failed' };
    case 'artifact-history-restore-started':
      if (state.status !== 'ready' || state.restore.status === 'restoring') return state;
      return {
        ...state,
        restore: {
          requestToken: action.requestToken,
          sourceVersionId: action.sourceVersionId,
          status: 'restoring',
        },
      };
    case 'artifact-history-restore-succeeded':
      if (
        state.status !== 'ready' ||
        state.restore.status !== 'restoring' ||
        state.restore.requestToken !== action.requestToken
      )
        return state;
      return { ...state, restore: { message: action.message, status: 'restored' } };
    case 'artifact-history-restore-failed':
      if (
        state.status !== 'ready' ||
        state.restore.status !== 'restoring' ||
        state.restore.requestToken !== action.requestToken
      )
        return state;
      return {
        ...state,
        restore: { reason: action.reason, retryable: action.retryable, status: 'failed' },
      };
    case 'artifact-history-cleared':
      return INITIAL_ARTIFACT_HISTORY_STATE;
  }
}
