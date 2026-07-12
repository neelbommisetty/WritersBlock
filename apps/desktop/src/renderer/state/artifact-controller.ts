import { DESKTOP_PROTOCOL_VERSION, type DesktopApi } from '../../contracts/desktop-api.js';
import type { ArtifactSnapshot } from '../../contracts/artifact-workspace.js';
import {
  canSaveArtifact,
  canSwitchArtifact,
  selectedArtifactId,
  type ArtifactWorkspaceAction,
  type ArtifactWorkspaceState,
} from './artifact-state.js';

export interface ArtifactController {
  clear(): void;
  load(
    projectId: ArtifactSnapshot['projectId'],
    artifactId: ArtifactSnapshot['artifactId'],
  ): Promise<ArtifactSnapshot | undefined>;
  reload(): Promise<ArtifactSnapshot | undefined>;
  save(): Promise<void>;
}

export interface ArtifactControllerDependencies {
  readonly api: Pick<DesktopApi, 'readArtifact' | 'saveArtifact'>;
  readonly canOperate?: () => boolean;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: ArtifactWorkspaceAction) => void;
  readonly getState: () => ArtifactWorkspaceState;
}

export function createArtifactController({
  api,
  canOperate = () => true,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
  getState,
}: ArtifactControllerDependencies): ArtifactController {
  let latestRequestToken = 0;
  let pendingSaveToken: number | undefined;

  const clear = (): void => {
    latestRequestToken += 1;
    dispatch({ type: 'artifact-cleared' });
  };

  const loadArtifact = async (
    projectId: ArtifactSnapshot['projectId'],
    artifactId: ArtifactSnapshot['artifactId'],
    force: boolean,
  ): Promise<ArtifactSnapshot | undefined> => {
    const current = getState();
    if (
      (!force && !canOperate()) ||
      !canSwitchArtifact(current) ||
      (!force && selectedArtifactId(current) === artifactId)
    ) {
      return undefined;
    }
    latestRequestToken += 1;
    const requestToken = latestRequestToken;
    dispatch({ artifactId, requestToken, type: 'artifact-load-started' });
    try {
      const result = await api.readArtifact({
        artifactId,
        projectId,
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: createRequestId(),
      });
      if (requestToken !== latestRequestToken) return;
      if (result.ok) {
        if (result.value.artifactId !== artifactId || result.value.projectId !== projectId) {
          dispatch({ reason: 'INVALID_RESPONSE', requestToken, type: 'artifact-load-failed' });
          return;
        }
        dispatch({ requestToken, type: 'artifact-load-succeeded', value: result.value });
        return result.value;
      } else {
        dispatch({ reason: result.error.code, requestToken, type: 'artifact-load-failed' });
      }
    } catch {
      if (requestToken !== latestRequestToken) return;
      dispatch({ reason: 'UNEXPECTED_FAILURE', requestToken, type: 'artifact-load-failed' });
    }
    return undefined;
  };

  const load = (
    projectId: ArtifactSnapshot['projectId'],
    artifactId: ArtifactSnapshot['artifactId'],
  ): Promise<ArtifactSnapshot | undefined> => loadArtifact(projectId, artifactId, false);

  const reload = (): Promise<ArtifactSnapshot | undefined> => {
    const state = getState();
    if (state.status !== 'ready' && state.status !== 'too-large') {
      return Promise.resolve(undefined);
    }
    return loadArtifact(state.artifact.projectId, state.artifact.artifactId, true);
  };

  const save = async (): Promise<void> => {
    const state = getState();
    if (
      !canOperate() ||
      !canSaveArtifact(state) ||
      state.status !== 'ready' ||
      pendingSaveToken !== undefined
    ) {
      return;
    }
    latestRequestToken += 1;
    const requestToken = latestRequestToken;
    const submittedDraft = state.draft;
    const { artifactId, projectId, versionId: baseVersionId } = state.artifact;
    pendingSaveToken = requestToken;
    dispatch({ requestToken, submittedDraft, type: 'artifact-save-started' });
    try {
      const result = await api.saveArtifact({
        artifactId,
        baseVersionId,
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
            type: 'artifact-save-failed',
          });
          return;
        }
        dispatch({ requestToken, type: 'artifact-save-succeeded', value: result.value });
      } else {
        dispatch({
          reason: result.error.code,
          recoveryAction: result.error.recoveryAction,
          requestToken,
          type: 'artifact-save-failed',
        });
      }
    } catch {
      if (requestToken !== latestRequestToken) return;
      dispatch({
        reason: 'UNEXPECTED_FAILURE',
        recoveryAction: 'retry',
        requestToken,
        type: 'artifact-save-failed',
      });
    } finally {
      if (pendingSaveToken === requestToken) pendingSaveToken = undefined;
    }
  };

  return Object.freeze({ clear, load, reload, save });
}
