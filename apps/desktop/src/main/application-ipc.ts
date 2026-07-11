import {
  DESKTOP_CHANNELS,
  DesktopErrorSchema,
  HealthRequestSchema,
  HealthResponseSchema,
  LifecycleStatusEventSchema,
  type DesktopError,
  type HealthResult,
  type LifecycleStatusEvent,
} from '../contracts/desktop-api.js';
import type { ApplicationService } from './application-service.js';

export interface IpcInvokeEventLike {
  sender: unknown;
  senderFrame: unknown;
}

export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcInvokeEventLike, input: unknown) => unknown): void;
  removeHandler(channel: string): void;
}

export interface StatusTarget {
  send(channel: string, payload: unknown): void;
}

export interface AuthorizedWebContents {
  readonly mainFrame: unknown;
}

export interface RegisterApplicationIpcOptions {
  ipcMain: IpcMainLike;
  isAuthorizedSender(event: IpcInvokeEventLike): boolean;
  service: ApplicationService;
}

function failure(error: DesktopError): HealthResult {
  return { error: DesktopErrorSchema.parse(error), ok: false };
}

export function isAuthorizedApplicationSender(
  event: IpcInvokeEventLike,
  webContents: AuthorizedWebContents | null | undefined,
): boolean {
  try {
    return (
      webContents !== null &&
      webContents !== undefined &&
      event.sender === webContents &&
      event.senderFrame === webContents.mainFrame
    );
  } catch {
    return false;
  }
}

export function registerApplicationIpc(options: RegisterApplicationIpcOptions): () => void {
  options.ipcMain.handle(DESKTOP_CHANNELS.health, async (event, input): Promise<HealthResult> => {
    let isAuthorized = false;
    try {
      isAuthorized = options.isAuthorizedSender(event);
    } catch {
      isAuthorized = false;
    }
    if (!isAuthorized) {
      return failure({
        code: 'UNAUTHORIZED_SENDER',
        message: 'The request did not originate from the application window.',
      });
    }

    const request = HealthRequestSchema.safeParse(input);
    if (!request.success) {
      return failure({ code: 'INVALID_REQUEST', message: 'The health request is invalid.' });
    }

    try {
      const response = HealthResponseSchema.safeParse(await options.service.health(request.data));
      if (!response.success || response.data.requestId !== request.data.requestId) {
        return failure({
          code: 'INVALID_RESPONSE',
          message: 'The application returned an invalid health response.',
          requestId: request.data.requestId,
        });
      }
      return { ok: true, value: response.data };
    } catch {
      return failure({
        code: 'INTERNAL_ERROR',
        message: 'The application could not complete the health request.',
        requestId: request.data.requestId,
      });
    }
  });

  return () => options.ipcMain.removeHandler(DESKTOP_CHANNELS.health);
}

export function publishLifecycleStatus(target: StatusTarget, event: LifecycleStatusEvent): void {
  target.send(DESKTOP_CHANNELS.lifecycleStatus, LifecycleStatusEventSchema.parse(event));
}
