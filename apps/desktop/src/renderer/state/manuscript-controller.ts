import { DESKTOP_PROTOCOL_VERSION, type DesktopApi } from '../../contracts/desktop-api.js';
import type { ManuscriptWorkspaceAction } from './manuscript-state.js';

export interface ManuscriptController {
  clear(): void;
  load(): Promise<void>;
}

export interface ManuscriptControllerDependencies {
  readonly api: Pick<DesktopApi, 'readActiveManuscript'>;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: ManuscriptWorkspaceAction) => void;
}

export function createManuscriptController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
}: ManuscriptControllerDependencies): ManuscriptController {
  let latestRequestToken = 0;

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

  return Object.freeze({ clear, load });
}
