import { DESKTOP_PROTOCOL_VERSION, type DesktopApi } from '../../contracts/desktop-api.js';
import type { ProjectNavigatorAction } from './project-navigator-state.js';

export interface ProjectNavigatorController {
  clear(): void;
  load(): Promise<void>;
}

export interface ProjectNavigatorControllerDependencies {
  readonly api: Pick<DesktopApi, 'listProjectArtifacts'>;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: ProjectNavigatorAction) => void;
}

export function createProjectNavigatorController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
}: ProjectNavigatorControllerDependencies): ProjectNavigatorController {
  let latestRequestToken = 0;

  const clear = (): void => {
    latestRequestToken += 1;
    dispatch({ type: 'project-artifacts-cleared' });
  };

  const load = async (): Promise<void> => {
    latestRequestToken += 1;
    const requestToken = latestRequestToken;
    dispatch({ requestToken, type: 'project-artifacts-load-started' });
    try {
      const result = await api.listProjectArtifacts({
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: createRequestId(),
      });
      if (requestToken !== latestRequestToken) return;
      if (result.ok) {
        dispatch({ requestToken, type: 'project-artifacts-load-succeeded', value: result.value });
      } else {
        dispatch({
          reason: result.error.code,
          requestToken,
          type: 'project-artifacts-load-failed',
        });
      }
    } catch {
      if (requestToken !== latestRequestToken) return;
      dispatch({
        reason: 'UNEXPECTED_FAILURE',
        requestToken,
        type: 'project-artifacts-load-failed',
      });
    }
  };

  return Object.freeze({ clear, load });
}
