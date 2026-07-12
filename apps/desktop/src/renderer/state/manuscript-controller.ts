import { DESKTOP_PROTOCOL_VERSION, type DesktopApi } from '../../contracts/desktop-api.js';
import {
  canSaveManuscript,
  type ManuscriptWorkspaceAction,
  type ManuscriptWorkspaceState,
} from './manuscript-state.js';

export interface ManuscriptController {
  clear(): void;
  load(): Promise<void>;
  save(): Promise<void>;
}

export interface ManuscriptControllerDependencies {
  readonly api: Pick<DesktopApi, 'readActiveManuscript' | 'saveActiveManuscript'>;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: ManuscriptWorkspaceAction) => void;
  readonly getState: () => ManuscriptWorkspaceState;
}

export function createManuscriptController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
  getState,
}: ManuscriptControllerDependencies): ManuscriptController {
  let latestRequestToken = 0;
  let pendingSaveToken: number | undefined;

  const clear = (): void => {
    latestRequestToken += 1;
    dispatch({ type: 'manuscript-cleared' });
  };

  const load = async (): Promise<void> => {
    latestRequestToken += 1;
    const requestToken = latestRequestToken;
    dispatch({ requestToken, type: 'manuscript-load-started' });
    try {
      const result = await api.readActiveManuscript({
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: createRequestId(),
      });
      if (requestToken !== latestRequestToken) return;
      if (result.ok) {
        dispatch({ requestToken, type: 'manuscript-load-succeeded', value: result.value });
      } else {
        dispatch({ reason: result.error.code, requestToken, type: 'manuscript-load-failed' });
      }
    } catch {
      if (requestToken !== latestRequestToken) return;
      dispatch({ reason: 'UNEXPECTED_FAILURE', requestToken, type: 'manuscript-load-failed' });
    }
  };

  const save = async (): Promise<void> => {
    const state = getState();
    if (!canSaveManuscript(state) || state.status !== 'ready' || pendingSaveToken !== undefined) {
      return;
    }

    latestRequestToken += 1;
    const requestToken = latestRequestToken;
    const submittedDraft = state.draft;
    const artifactId = state.manuscript.artifactId;
    const projectId = state.manuscript.projectId;
    pendingSaveToken = requestToken;
    dispatch({ requestToken, submittedDraft, type: 'manuscript-save-started' });

    try {
      const result = await api.saveActiveManuscript({
        artifactId,
        baseVersionId: state.manuscript.versionId,
        content: submittedDraft,
        projectId,
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: createRequestId(),
      });
      if (requestToken !== latestRequestToken) return;
      if (result.ok) {
        if (result.value.artifactId !== artifactId || result.value.projectId !== projectId) {
          dispatch({
            reason: 'INVALID_RESPONSE',
            recoveryAction: 'retry',
            requestToken,
            type: 'manuscript-save-failed',
          });
          return;
        }
        dispatch({ requestToken, type: 'manuscript-save-succeeded', value: result.value });
      } else {
        dispatch({
          reason: result.error.code,
          recoveryAction: result.error.recoveryAction,
          requestToken,
          type: 'manuscript-save-failed',
        });
      }
    } catch {
      if (requestToken !== latestRequestToken) return;
      dispatch({
        reason: 'UNEXPECTED_FAILURE',
        recoveryAction: 'retry',
        requestToken,
        type: 'manuscript-save-failed',
      });
    } finally {
      if (pendingSaveToken === requestToken) pendingSaveToken = undefined;
    }
  };

  return Object.freeze({ clear, load, save });
}
