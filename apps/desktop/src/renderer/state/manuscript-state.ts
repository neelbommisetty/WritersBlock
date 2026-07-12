import type { ActiveManuscriptState } from '../../contracts/manuscript-workspace.js';
import type { RawMarkdownSelection } from '../editor/raw-markdown-adapter.js';

type ReadyManuscript = Extract<ActiveManuscriptState, { status: 'ready' }>;
type TooLargeManuscript = Extract<ActiveManuscriptState, { status: 'too-large' }>;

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
  | { readonly type: 'manuscript-cleared' };

export const INITIAL_MANUSCRIPT_WORKSPACE_STATE: ManuscriptWorkspaceState = { status: 'idle' };

const EMPTY_SELECTION: RawMarkdownSelection = {
  end: 0,
  start: 0,
  text: '',
  unit: 'utf16-code-unit',
};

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
    case 'manuscript-draft-changed':
      return state.status === 'ready' ? { ...state, draft: action.markdown } : state;
    case 'manuscript-selection-changed':
      return state.status === 'ready' ? { ...state, selection: action.selection } : state;
    case 'manuscript-cleared':
      return INITIAL_MANUSCRIPT_WORKSPACE_STATE;
  }
}
