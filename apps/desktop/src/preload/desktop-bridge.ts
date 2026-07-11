import {
  DESKTOP_CHANNELS,
  DesktopErrorSchema,
  HealthRequestSchema,
  HealthResultSchema,
  LifecycleStatusEventSchema,
  type DesktopApi,
  type DesktopError,
  type HealthResult,
  type LifecycleStatusEvent,
} from '../contracts/desktop-api.js';

type IpcListener = (event: unknown, payload: unknown) => void;

export interface IpcRendererLike {
  invoke(channel: string, input: unknown): Promise<unknown>;
  on(channel: string, listener: IpcListener): void;
  removeListener(channel: string, listener: IpcListener): void;
}

function failure(error: DesktopError): HealthResult {
  return { error: DesktopErrorSchema.parse(error), ok: false };
}

function subscribeToLifecycleStatus(ipcRenderer: IpcRendererLike, listener: unknown): () => void {
  if (typeof listener !== 'function') return () => undefined;
  const lifecycleListener = listener as (event: LifecycleStatusEvent) => void;

  let subscribed = true;
  const wrappedListener: IpcListener = (_event, payload) => {
    const status = LifecycleStatusEventSchema.safeParse(payload);
    if (status.success) lifecycleListener(status.data);
  };
  ipcRenderer.on(DESKTOP_CHANNELS.lifecycleStatus, wrappedListener);
  return () => {
    if (!subscribed) return;
    subscribed = false;
    ipcRenderer.removeListener(DESKTOP_CHANNELS.lifecycleStatus, wrappedListener);
  };
}

export function createDesktopBridge(ipcRenderer: IpcRendererLike): DesktopApi {
  const bridge: DesktopApi = {
    async health(input) {
      const request = HealthRequestSchema.safeParse(input);
      if (!request.success) {
        return failure({ code: 'INVALID_REQUEST', message: 'The health request is invalid.' });
      }

      try {
        const result = HealthResultSchema.safeParse(
          await ipcRenderer.invoke(DESKTOP_CHANNELS.health, request.data),
        );
        if (!result.success) {
          return failure({
            code: 'INVALID_RESPONSE',
            message: 'The application returned an invalid health response.',
            requestId: request.data.requestId,
          });
        }
        const responseRequestId = result.data.ok
          ? result.data.value.requestId
          : result.data.error.requestId;
        if (responseRequestId !== undefined && responseRequestId !== request.data.requestId) {
          return failure({
            code: 'INVALID_RESPONSE',
            message: 'The application returned an invalid health response.',
            requestId: request.data.requestId,
          });
        }
        return result.data;
      } catch {
        return failure({
          code: 'INTERNAL_ERROR',
          message: 'The application could not complete the health request.',
          requestId: request.data.requestId,
        });
      }
    },
    onLifecycleStatus(listener) {
      return subscribeToLifecycleStatus(ipcRenderer, listener);
    },
  };
  return Object.freeze(bridge);
}
