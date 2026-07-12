import type {
  ArtifactSaveError,
  ArtifactSnapshot,
  SaveArtifactValue,
} from '../../contracts/artifact-workspace.js';
import type { RawMarkdownSelection } from '../editor/raw-markdown-adapter.js';

type ReadyArtifact = Extract<ArtifactSnapshot, { status: 'ready' }>;
type TooLargeArtifact = Extract<ArtifactSnapshot, { status: 'too-large' }>;

export type ArtifactSaveFailureReason = ArtifactSaveError['code'] | 'UNEXPECTED_FAILURE';
export type ArtifactLoadFailureReason =
  | 'ARTIFACT_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'INVALID_REQUEST'
  | 'INVALID_RESPONSE'
  | 'NO_ACTIVE_PROJECT'
  | 'STALE_PROJECT'
  | 'UNAUTHORIZED_SENDER'
  | 'UNEXPECTED_FAILURE';

export type ArtifactSaveState =
  | { readonly status: 'saved' }
  | { readonly status: 'dirty' }
  | { readonly requestToken: number; readonly status: 'saving'; readonly submittedDraft: string }
  | {
      readonly reason: ArtifactSaveFailureReason;
      readonly recoveryAction: ArtifactSaveError['recoveryAction'];
      readonly status: 'failed';
    };

interface PendingArtifactSelection {
  readonly artifactId: ArtifactSnapshot['artifactId'];
  readonly requestToken: number;
}

interface SelectedArtifactState {
  readonly pendingSelection?: PendingArtifactSelection;
  readonly selectionFailure?: ArtifactLoadFailureReason;
}

export type ArtifactWorkspaceState =
  | { readonly status: 'idle' }
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly requestToken: number;
      readonly status: 'loading';
    }
  | (SelectedArtifactState & {
      readonly artifact: TooLargeArtifact;
      readonly status: 'too-large';
    })
  | (SelectedArtifactState & {
      readonly artifact: ReadyArtifact;
      readonly draft: string;
      readonly save: ArtifactSaveState;
      readonly selection: RawMarkdownSelection;
      readonly status: 'ready';
    })
  | {
      readonly reason: ArtifactLoadFailureReason;
      readonly requestToken: number;
      readonly status: 'failed';
    };

export type ArtifactWorkspaceAction =
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly requestToken: number;
      readonly type: 'artifact-load-started';
    }
  | {
      readonly requestToken: number;
      readonly type: 'artifact-load-succeeded';
      readonly value: ArtifactSnapshot;
    }
  | {
      readonly reason: ArtifactLoadFailureReason;
      readonly requestToken: number;
      readonly type: 'artifact-load-failed';
    }
  | { readonly markdown: string; readonly type: 'artifact-draft-changed' }
  | { readonly selection: RawMarkdownSelection; readonly type: 'artifact-selection-changed' }
  | {
      readonly requestToken: number;
      readonly submittedDraft: string;
      readonly type: 'artifact-save-started';
    }
  | {
      readonly requestToken: number;
      readonly type: 'artifact-save-succeeded';
      readonly value: SaveArtifactValue;
    }
  | {
      readonly reason: ArtifactSaveFailureReason;
      readonly recoveryAction: ArtifactSaveError['recoveryAction'];
      readonly requestToken: number;
      readonly type: 'artifact-save-failed';
    }
  | { readonly type: 'artifact-cleared' };

export type ArtifactWorkspaceCommand =
  | {
      readonly artifactId: ArtifactSnapshot['artifactId'];
      readonly projectId: ArtifactSnapshot['projectId'];
      readonly type: 'artifact-open-requested';
    }
  | { readonly type: 'artifact-reload-requested' }
  | { readonly type: 'artifact-save-requested' };

export type ArtifactWorkspaceDispatch = (
  action: ArtifactWorkspaceAction | ArtifactWorkspaceCommand,
) => void;

export const INITIAL_ARTIFACT_WORKSPACE_STATE: ArtifactWorkspaceState = { status: 'idle' };

const EMPTY_SELECTION: RawMarkdownSelection = {
  end: 0,
  start: 0,
  text: '',
  unit: 'utf16-code-unit',
};

export function selectedArtifactId(
  state: ArtifactWorkspaceState,
): ArtifactSnapshot['artifactId'] | undefined {
  return state.status === 'ready' || state.status === 'too-large'
    ? state.artifact.artifactId
    : undefined;
}

export function canEditArtifact(state: ArtifactWorkspaceState): boolean {
  return (
    state.status === 'ready' &&
    state.pendingSelection === undefined &&
    state.artifact.availability === 'present' &&
    state.artifact.projectState === 'ready'
  );
}

export function canSaveArtifact(state: ArtifactWorkspaceState): boolean {
  if (!canEditArtifact(state) || state.status !== 'ready') return false;
  if (state.draft === state.artifact.content || state.save.status === 'saving') return false;
  return state.save.status !== 'failed' || state.save.recoveryAction === 'retry';
}

export function canSwitchArtifact(state: ArtifactWorkspaceState): boolean {
  if (state.status === 'idle' || state.status === 'failed' || state.status === 'too-large') {
    return state.status !== 'too-large' || state.pendingSelection === undefined;
  }
  return (
    state.status === 'ready' &&
    state.pendingSelection === undefined &&
    state.save.status === 'saved'
  );
}

function acceptsLoadToken(state: ArtifactWorkspaceState, requestToken: number): boolean {
  if (state.status === 'loading') return state.requestToken === requestToken;
  if (state.status === 'ready' || state.status === 'too-large') {
    return state.pendingSelection?.requestToken === requestToken;
  }
  return false;
}

export function artifactWorkspaceReducer(
  state: ArtifactWorkspaceState,
  action: ArtifactWorkspaceAction,
): ArtifactWorkspaceState {
  switch (action.type) {
    case 'artifact-load-started':
      if (!canSwitchArtifact(state)) return state;
      if (state.status === 'ready' || state.status === 'too-large') {
        return {
          ...state,
          pendingSelection: { artifactId: action.artifactId, requestToken: action.requestToken },
          selectionFailure: undefined,
        };
      }
      return {
        artifactId: action.artifactId,
        requestToken: action.requestToken,
        status: 'loading',
      };
    case 'artifact-load-succeeded':
      if (!acceptsLoadToken(state, action.requestToken)) return state;
      if (action.value.status === 'too-large') {
        return { artifact: action.value, status: 'too-large' };
      }
      return {
        artifact: action.value,
        draft: action.value.content,
        save: { status: 'saved' },
        selection: EMPTY_SELECTION,
        status: 'ready',
      };
    case 'artifact-load-failed':
      if (!acceptsLoadToken(state, action.requestToken)) return state;
      if (state.status === 'ready' || state.status === 'too-large') {
        return {
          ...state,
          pendingSelection: undefined,
          selectionFailure: action.reason,
        };
      }
      return { reason: action.reason, requestToken: action.requestToken, status: 'failed' };
    case 'artifact-draft-changed': {
      if (!canEditArtifact(state) || state.status !== 'ready') return state;
      const save: ArtifactSaveState =
        state.save.status === 'saving' || state.save.status === 'failed'
          ? state.save
          : { status: action.markdown === state.artifact.content ? 'saved' : 'dirty' };
      if (action.markdown === state.draft && save === state.save) return state;
      return { ...state, draft: action.markdown, save };
    }
    case 'artifact-selection-changed':
      return state.status === 'ready' ? { ...state, selection: action.selection } : state;
    case 'artifact-save-started':
      if (
        !canSaveArtifact(state) ||
        state.status !== 'ready' ||
        action.submittedDraft !== state.draft
      ) {
        return state;
      }
      return {
        ...state,
        save: {
          requestToken: action.requestToken,
          status: 'saving',
          submittedDraft: action.submittedDraft,
        },
      };
    case 'artifact-save-succeeded': {
      if (
        state.status !== 'ready' ||
        state.save.status !== 'saving' ||
        state.save.requestToken !== action.requestToken
      ) {
        return state;
      }
      const persistedContent = state.save.submittedDraft;
      return {
        ...state,
        artifact: {
          ...state.artifact,
          content: persistedContent,
          versionId: action.value.versionId,
        },
        save: { status: state.draft === persistedContent ? 'saved' : 'dirty' },
      };
    }
    case 'artifact-save-failed':
      if (
        state.status !== 'ready' ||
        state.save.status !== 'saving' ||
        state.save.requestToken !== action.requestToken
      ) {
        return state;
      }
      return {
        ...state,
        save: {
          reason: action.reason,
          recoveryAction: action.recoveryAction,
          status: 'failed',
        },
      };
    case 'artifact-cleared':
      return INITIAL_ARTIFACT_WORKSPACE_STATE;
  }
}
