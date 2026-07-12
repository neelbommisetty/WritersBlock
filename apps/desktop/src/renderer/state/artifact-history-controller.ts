import { DESKTOP_PROTOCOL_VERSION, type DesktopApi } from '../../contracts/desktop-api.js';
import type { ArtifactVersionSummary } from '../../contracts/artifact-history.js';
import type { ArtifactSnapshot } from '../../contracts/artifact-workspace.js';
import type { ArtifactWorkspaceState } from './artifact-state.js';
import type { ArtifactHistoryAction, ArtifactHistoryState } from './artifact-history-state.js';

export interface ArtifactHistoryController {
  clear(): void;
  load(): Promise<void>;
  restore(sourceVersionId: ArtifactVersionSummary['versionId']): Promise<void>;
}

export interface ArtifactHistoryControllerDependencies {
  readonly api: Pick<DesktopApi, 'listArtifactVersions' | 'restoreArtifactVersion'>;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: ArtifactHistoryAction) => void;
  readonly getArtifactState: () => ArtifactWorkspaceState;
  readonly getState: () => ArtifactHistoryState;
  readonly reloadArtifact: () => Promise<ArtifactSnapshot | undefined>;
}

function savedArtifact(state: ArtifactWorkspaceState) {
  return state.status === 'ready' &&
    state.pendingSelection === undefined &&
    state.artifact.availability === 'present' &&
    state.artifact.projectState === 'ready' &&
    state.save.status === 'saved'
    ? state.artifact
    : undefined;
}

export function createArtifactHistoryController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
  getArtifactState,
  getState,
  reloadArtifact,
}: ArtifactHistoryControllerDependencies): ArtifactHistoryController {
  let latestToken = 0;
  let activeRestoreToken: number | undefined;

  const clear = (): void => {
    latestToken += 1;
    activeRestoreToken = undefined;
    dispatch({ type: 'artifact-history-cleared' });
  };

  const loadIdentity = async (
    artifact: Extract<ArtifactSnapshot, { status: 'ready' }>,
    restoredMessage?: string,
  ): Promise<void> => {
    latestToken += 1;
    const requestToken = latestToken;
    dispatch({
      artifactId: artifact.artifactId,
      currentVersionId: artifact.versionId,
      projectId: artifact.projectId,
      requestToken,
      type: 'artifact-history-load-started',
    });
    const requestId = createRequestId();
    try {
      const result = await api.listArtifactVersions({
        artifactId: artifact.artifactId,
        projectId: artifact.projectId,
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId,
      });
      const current = getArtifactState();
      if (
        requestToken !== latestToken ||
        current.status !== 'ready' ||
        current.artifact.artifactId !== artifact.artifactId ||
        current.artifact.versionId !== artifact.versionId
      )
        return;
      if (!result.ok) {
        dispatch({ reason: result.error.code, requestToken, type: 'artifact-history-load-failed' });
        return;
      }
      if (
        result.requestId !== requestId ||
        result.value.artifactId !== artifact.artifactId ||
        result.value.projectId !== artifact.projectId ||
        result.value.currentVersionId !== artifact.versionId
      ) {
        dispatch({
          reason: 'INVALID_RESPONSE',
          requestToken,
          type: 'artifact-history-load-failed',
        });
        return;
      }
      dispatch({
        artifactId: artifact.artifactId,
        currentVersionId: artifact.versionId,
        projectId: artifact.projectId,
        requestToken,
        ...(restoredMessage === undefined ? {} : { restoredMessage }),
        truncated: result.value.truncated,
        type: 'artifact-history-load-succeeded',
        versions: result.value.versions,
      });
    } catch {
      if (requestToken === latestToken)
        dispatch({
          reason: 'UNEXPECTED_FAILURE',
          requestToken,
          type: 'artifact-history-load-failed',
        });
    }
  };

  const load = (): Promise<void> => {
    const artifact = savedArtifact(getArtifactState());
    return artifact === undefined ? Promise.resolve() : loadIdentity(artifact);
  };

  const restore = async (sourceVersionId: ArtifactVersionSummary['versionId']): Promise<void> => {
    const artifact = savedArtifact(getArtifactState());
    const history = getState();
    if (
      artifact === undefined ||
      history.status !== 'ready' ||
      history.restore.status === 'restoring' ||
      activeRestoreToken !== undefined ||
      history.artifactId !== artifact.artifactId ||
      history.currentVersionId !== artifact.versionId ||
      !history.versions.some((version) => version.versionId === sourceVersionId && !version.current)
    )
      return;
    latestToken += 1;
    const requestToken = latestToken;
    const sourceOrdinal = history.versions.find(
      (version) => version.versionId === sourceVersionId,
    )?.ordinal;
    if (sourceOrdinal === undefined) return;
    activeRestoreToken = requestToken;
    dispatch({ requestToken, sourceVersionId, type: 'artifact-history-restore-started' });
    const requestId = createRequestId();
    try {
      const result = await api.restoreArtifactVersion({
        artifactId: artifact.artifactId,
        expectedCurrentVersionId: artifact.versionId,
        projectId: artifact.projectId,
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId,
        sourceVersionId,
      });
      if (activeRestoreToken !== requestToken) return;
      if (!result.ok) {
        dispatch({
          reason: result.error.code,
          requestToken,
          retryable: result.error.recoveryAction === 'retry',
          type: 'artifact-history-restore-failed',
        });
        return;
      }
      if (
        result.requestId !== requestId ||
        result.value.artifactId !== artifact.artifactId ||
        result.value.projectId !== artifact.projectId ||
        result.value.sourceVersionId !== sourceVersionId
      ) {
        dispatch({
          reason: 'INVALID_RESPONSE',
          requestToken,
          retryable: true,
          type: 'artifact-history-restore-failed',
        });
        return;
      }
      const reloaded = await reloadArtifact();
      if (
        reloaded?.status !== 'ready' ||
        reloaded.artifactId !== artifact.artifactId ||
        reloaded.versionId !== result.value.versionId
      ) {
        dispatch({
          reason: 'REFRESH_FAILED',
          requestToken,
          retryable: false,
          type: 'artifact-history-restore-failed',
        });
        return;
      }
      await loadIdentity(
        reloaded,
        `Version ${sourceOrdinal} restored as new version ${result.value.ordinal}.`,
      );
    } catch {
      if (activeRestoreToken === requestToken)
        dispatch({
          reason: 'UNEXPECTED_FAILURE',
          requestToken,
          retryable: true,
          type: 'artifact-history-restore-failed',
        });
    } finally {
      if (activeRestoreToken === requestToken) activeRestoreToken = undefined;
    }
  };

  return Object.freeze({ clear, load, restore });
}
