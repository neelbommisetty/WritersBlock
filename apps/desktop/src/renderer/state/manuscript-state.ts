import type {
  ActiveManuscriptState,
  ManuscriptSaveError,
  SaveActiveManuscriptValue,
} from '../../contracts/manuscript-workspace.js';
import type { RawMarkdownSelection } from '../editor/raw-markdown-adapter.js';

type ReadyManuscript = Extract<ActiveManuscriptState, { status: 'ready' }>;
type TooLargeManuscript = Extract<ActiveManuscriptState, { status: 'too-large' }>;

export type ManuscriptSaveFailureReason = ManuscriptSaveError['code'] | 'UNEXPECTED_FAILURE';

export type ManuscriptSaveState =
  | { readonly status: 'saved' }
  | { readonly status: 'dirty' }
  | {
      readonly requestToken: number;
      readonly status: 'saving';
      readonly submittedDraft: string;
    }
  | {
      readonly reason: ManuscriptSaveFailureReason;
      readonly recoveryAction: ManuscriptSaveError['recoveryAction'];
      readonly status: 'failed';
    };

export type ManuscriptWorkspaceState =
  | { readonly status: 'idle' }
  | { readonly requestToken: number; readonly status: 'loading' }
  | { readonly requestToken: number; readonly status: 'no-project' }
  | { readonly requestToken: number; readonly status: 'no-manuscript' }
  | {
      readonly manuscript: TooLargeManuscript;
      readonly requestToken: number;
      readonly status: 'too-large';
    }
  | {
      readonly draft: string;
      readonly manuscript: ReadyManuscript;
      readonly requestToken: number;
      readonly save: ManuscriptSaveState;
      readonly selection: RawMarkdownSelection;
      readonly status: 'ready';
    }
  | {
      readonly reason:
        | 'INTERNAL_ERROR'
        | 'INVALID_REQUEST'
        | 'INVALID_RESPONSE'
        | 'UNAUTHORIZED_SENDER'
        | 'UNEXPECTED_FAILURE';
      readonly requestToken: number;
      readonly status: 'failed';
    };

export type ManuscriptWorkspaceAction =
  | { readonly requestToken: number; readonly type: 'manuscript-load-started' }
  | {
      readonly requestToken: number;
      readonly type: 'manuscript-load-succeeded';
      readonly value: ActiveManuscriptState;
    }
  | {
      readonly reason: Extract<ManuscriptWorkspaceState, { status: 'failed' }>['reason'];
      readonly requestToken: number;
      readonly type: 'manuscript-load-failed';
    }
  | { readonly markdown: string; readonly type: 'manuscript-draft-changed' }
  | { readonly selection: RawMarkdownSelection; readonly type: 'manuscript-selection-changed' }
  | {
      readonly requestToken: number;
      readonly submittedDraft: string;
      readonly type: 'manuscript-save-started';
    }
  | {
      readonly requestToken: number;
      readonly type: 'manuscript-save-succeeded';
      readonly value: SaveActiveManuscriptValue;
    }
  | {
      readonly reason: ManuscriptSaveFailureReason;
      readonly recoveryAction: ManuscriptSaveError['recoveryAction'];
      readonly requestToken: number;
      readonly type: 'manuscript-save-failed';
    }
  | { readonly type: 'manuscript-cleared' };

export type ManuscriptWorkspaceCommand =
  | { readonly type: 'manuscript-reload-requested' }
  | { readonly type: 'manuscript-save-requested' };

export type ManuscriptWorkspaceDispatch = (
  action: ManuscriptWorkspaceAction | ManuscriptWorkspaceCommand,
) => void;

export const INITIAL_MANUSCRIPT_WORKSPACE_STATE: ManuscriptWorkspaceState = { status: 'idle' };

const EMPTY_SELECTION: RawMarkdownSelection = {
  end: 0,
  start: 0,
  text: '',
  unit: 'utf16-code-unit',
};

export function canEditManuscript(state: ManuscriptWorkspaceState): boolean {
  return (
    state.status === 'ready' &&
    state.manuscript.availability === 'present' &&
    state.manuscript.projectState === 'ready'
  );
}

export function canSaveManuscript(state: ManuscriptWorkspaceState): boolean {
  if (!canEditManuscript(state) || state.status !== 'ready') return false;
  if (state.draft === state.manuscript.content || state.save.status === 'saving') return false;
  return state.save.status !== 'failed' || state.save.recoveryAction === 'retry';
}

export function manuscriptWorkspaceReducer(
  state: ManuscriptWorkspaceState,
  action: ManuscriptWorkspaceAction,
): ManuscriptWorkspaceState {
  switch (action.type) {
    case 'manuscript-load-started':
      return { requestToken: action.requestToken, status: 'loading' };
    case 'manuscript-load-succeeded':
      if (state.status !== 'loading' || state.requestToken !== action.requestToken) return state;
      if (action.value.status === 'ready') {
        return {
          draft: action.value.content,
          manuscript: action.value,
          requestToken: action.requestToken,
          save: { status: 'saved' },
          selection: EMPTY_SELECTION,
          status: 'ready',
        };
      }
      if (action.value.status === 'too-large') {
        return {
          manuscript: action.value,
          requestToken: action.requestToken,
          status: 'too-large',
        };
      }
      return { requestToken: action.requestToken, status: action.value.status };
    case 'manuscript-load-failed':
      if (state.status !== 'loading' || state.requestToken !== action.requestToken) return state;
      return {
        reason: action.reason,
        requestToken: action.requestToken,
        status: 'failed',
      };
    case 'manuscript-draft-changed': {
      if (!canEditManuscript(state) || state.status !== 'ready') return state;
      const save: ManuscriptSaveState =
        state.save.status === 'saving' || state.save.status === 'failed'
          ? state.save
          : {
              status: action.markdown === state.manuscript.content ? 'saved' : 'dirty',
            };
      if (action.markdown === state.draft && save === state.save) return state;
      return { ...state, draft: action.markdown, save };
    }
    case 'manuscript-selection-changed':
      return state.status === 'ready' ? { ...state, selection: action.selection } : state;
    case 'manuscript-save-started':
      if (
        !canSaveManuscript(state) ||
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
    case 'manuscript-save-succeeded': {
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
        manuscript: {
          ...state.manuscript,
          content: persistedContent,
          versionId: action.value.versionId,
        },
        save: { status: state.draft === persistedContent ? 'saved' : 'dirty' },
      };
    }
    case 'manuscript-save-failed':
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
    case 'manuscript-cleared':
      return INITIAL_MANUSCRIPT_WORKSPACE_STATE;
  }
}
