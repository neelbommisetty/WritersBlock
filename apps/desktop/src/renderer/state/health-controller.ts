import {
  DESKTOP_PROTOCOL_VERSION,
  type DesktopApi,
  type LifecycleStatusEvent,
} from '../../contracts/desktop-api.js';
import type { WorkspaceAction } from './workspace-state.js';

export type WorkspaceDispatch = (action: WorkspaceAction) => void;

export interface HealthController {
  checkHealth(): Promise<void>;
  start(): () => void;
}

export interface HealthControllerDependencies {
  readonly api: Pick<DesktopApi, 'health' | 'onLifecycleStatus'>;
  readonly createRequestId?: () => string;
  readonly dispatch: WorkspaceDispatch;
}

export function createHealthController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
}: HealthControllerDependencies): HealthController {
  let active = false;
  let generation = 0;
  let latestRequestToken = 0;
  let unsubscribeLifecycle: (() => void) | null = null;

  const nextRequestToken = (): number => {
    latestRequestToken += 1;
    return latestRequestToken;
  };

  const checkHealth = async (): Promise<void> => {
    if (!active) return;

    const requestGeneration = generation;
    const requestToken = nextRequestToken();
    dispatch({ requestToken, type: 'health-check-started' });

    try {
      const result = await api.health({
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: createRequestId(),
      });
      if (!active || requestGeneration !== generation) return;

      if (result.ok) {
        dispatch({
          appVersion: result.value.appVersion,
          requestToken,
          type: 'health-check-succeeded',
        });
      } else {
        dispatch({
          reason: result.error.code,
          requestToken,
          type: 'health-check-failed',
        });
      }
    } catch {
      if (!active || requestGeneration !== generation) return;
      dispatch({
        reason: 'UNEXPECTED_FAILURE',
        requestToken,
        type: 'health-check-failed',
      });
    }
  };

  const receiveLifecycleStatus = (event: LifecycleStatusEvent): void => {
    if (!active) return;
    if (event.status === 'ready') {
      void checkHealth();
      return;
    }

    dispatch({
      reason: 'LIFECYCLE_CLOSING',
      requestToken: nextRequestToken(),
      type: 'health-invalidated',
    });
  };

  const start = (): (() => void) => {
    if (active) return () => undefined;

    active = true;
    generation += 1;
    const startedGeneration = generation;
    try {
      unsubscribeLifecycle = api.onLifecycleStatus(receiveLifecycleStatus);
    } catch {
      unsubscribeLifecycle = null;
    }
    void checkHealth();

    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      if (!active || generation !== startedGeneration) return;

      active = false;
      generation += 1;
      const unsubscribe = unsubscribeLifecycle;
      unsubscribeLifecycle = null;
      try {
        unsubscribe?.();
      } catch {
        // Teardown must remain safe during renderer shutdown.
      }
    };
  };

  return Object.freeze({ checkHealth, start });
}
