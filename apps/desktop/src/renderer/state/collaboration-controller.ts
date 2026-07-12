import { DESKTOP_PROTOCOL_VERSION, type DesktopApi } from '../../contracts/desktop-api.js';
import type { RunAgentRequest } from '../../contracts/collaboration.js';
import type { ArtifactWorkspaceState } from './artifact-state.js';
import {
  canStartCollaborationRun,
  type CollaborationAction,
  type CollaborationState,
} from './collaboration-state.js';

export interface CollaborationController {
  cancel(): Promise<void>;
  clear(): void;
  run(): Promise<void>;
}

export interface CollaborationControllerDependencies {
  readonly api: Pick<DesktopApi, 'cancelAgent' | 'runAgent'>;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: CollaborationAction) => void;
  readonly getArtifactState: () => ArtifactWorkspaceState;
  readonly getState: () => CollaborationState;
}

interface ActiveRun {
  readonly projectId: Extract<ArtifactWorkspaceState, { status: 'ready' }>['artifact']['projectId'];
  readonly requestId: string;
  readonly requestToken: number;
}

function isSavedActiveArtifact(
  state: ArtifactWorkspaceState,
): state is Extract<ArtifactWorkspaceState, { status: 'ready' }> {
  return (
    state.status === 'ready' &&
    state.pendingSelection === undefined &&
    state.artifact.availability === 'present' &&
    state.artifact.projectState === 'ready' &&
    state.save.status === 'saved'
  );
}

export function createCollaborationController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
  getArtifactState,
  getState,
}: CollaborationControllerDependencies): CollaborationController {
  let latestRequestToken = 0;
  let activeRun: ActiveRun | undefined;

  const run = async (): Promise<void> => {
    const state = getState();
    const artifact = getArtifactState();
    if (!canStartCollaborationRun(state) || !isSavedActiveArtifact(artifact)) return;

    latestRequestToken += 1;
    const requestToken = latestRequestToken;
    const requestId = createRequestId();
    const submittedInstruction = state.instruction.trim();
    const submittedMode = state.mode;
    const { end, start } = artifact.selection;
    const context =
      end > start
        ? {
            artifactId: artifact.artifact.artifactId,
            range: { end, start, unit: 'utf16-code-unit' as const },
            versionId: artifact.artifact.versionId,
          }
        : null;
    const requestBase = {
      instruction: submittedInstruction,
      projectId: artifact.artifact.projectId,
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      requestId,
    } as const;
    let request: RunAgentRequest;
    if (submittedMode === 'revise') {
      if (context === null) return;
      request = { ...requestBase, context, mode: 'revise' };
    } else {
      request = { ...requestBase, context, mode: submittedMode };
    }
    const runIdentity: ActiveRun = {
      projectId: artifact.artifact.projectId,
      requestId,
      requestToken,
    };
    activeRun = runIdentity;
    dispatch({
      requestToken,
      submittedInstruction,
      submittedMode,
      type: 'collaboration-run-started',
    });

    try {
      const result = await api.runAgent(request);
      if (activeRun !== runIdentity) return;
      if (result.ok) {
        if (result.requestId !== requestId) {
          dispatch({
            reason: 'INVALID_RESPONSE',
            requestToken,
            retryable: true,
            type: 'collaboration-run-failed',
          });
          return;
        }
        dispatch({ requestToken, type: 'collaboration-run-succeeded', value: result.value });
        return;
      }
      if (result.error.requestId !== undefined && result.error.requestId !== requestId) {
        dispatch({
          reason: 'INVALID_RESPONSE',
          requestToken,
          retryable: true,
          type: 'collaboration-run-failed',
        });
      } else if (result.error.code === 'CANCELLED') {
        dispatch({ requestToken, type: 'collaboration-run-cancelled' });
      } else {
        dispatch({
          reason: result.error.code,
          requestToken,
          retryable: result.error.recoveryAction === 'retry',
          type: 'collaboration-run-failed',
        });
      }
    } catch {
      if (activeRun !== runIdentity) return;
      dispatch({
        reason: 'UNEXPECTED_FAILURE',
        requestToken,
        retryable: true,
        type: 'collaboration-run-failed',
      });
    } finally {
      if (activeRun === runIdentity) activeRun = undefined;
    }
  };

  const cancel = async (): Promise<void> => {
    const target = activeRun;
    if (target === undefined) return;
    const state = getState();
    if (
      state.run.status !== 'working' ||
      state.run.requestToken !== target.requestToken ||
      state.run.cancellationRequested
    ) {
      return;
    }
    dispatch({ requestToken: target.requestToken, type: 'collaboration-cancellation-requested' });
    const requestId = createRequestId();
    try {
      const result = await api.cancelAgent({
        projectId: target.projectId,
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId,
        targetRequestId: target.requestId,
      });
      if (activeRun !== target) return;
      if (
        !result.ok ||
        result.requestId !== requestId ||
        result.value.targetRequestId !== target.requestId
      ) {
        dispatch({
          reason: result.ok ? 'INVALID_RESPONSE' : result.error.code,
          requestToken: target.requestToken,
          retryable: result.ok || result.error.recoveryAction === 'retry',
          type: 'collaboration-run-failed',
        });
      }
    } catch {
      if (activeRun !== target) return;
      dispatch({
        reason: 'UNEXPECTED_FAILURE',
        requestToken: target.requestToken,
        retryable: true,
        type: 'collaboration-run-failed',
      });
    }
  };

  const clear = (): void => {
    const target = activeRun;
    latestRequestToken += 1;
    activeRun = undefined;
    dispatch({ type: 'collaboration-cleared' });
    if (target !== undefined) {
      void api
        .cancelAgent({
          projectId: target.projectId,
          protocolVersion: DESKTOP_PROTOCOL_VERSION,
          requestId: createRequestId(),
          targetRequestId: target.requestId,
        })
        .catch(() => undefined);
    }
  };

  return Object.freeze({ cancel, clear, run });
}
