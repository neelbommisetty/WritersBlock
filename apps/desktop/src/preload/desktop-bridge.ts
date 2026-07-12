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
import {
  ActiveManuscriptResultSchema,
  ManuscriptSaveErrorSchema,
  ManuscriptWorkspaceErrorSchema,
  ReadActiveManuscriptRequestSchema,
  SaveActiveManuscriptRequestSchema,
  SaveActiveManuscriptResultSchema,
  type ActiveManuscriptResult,
  type SaveActiveManuscriptResult,
} from '../contracts/manuscript-workspace.js';
import {
  CancelImportRequestSchema,
  ConfirmImportRequestSchema,
  CreateProjectRequestSchema,
  DirectorySelectionResultSchema,
  ImportCancellationResultSchema,
  ImportPreviewResultSchema,
  OnboardingErrorSchema,
  OpenProjectRequestSchema,
  OpenRecentProjectRequestSchema,
  PreviewImportRequestSchema,
  ProjectOperationResultSchema,
  RecentProjectResultSchema,
  SelectDirectoryRequestSchema,
  type OnboardingError,
} from '../contracts/project-onboarding.js';
import { z } from 'zod';

type IpcListener = (event: unknown, payload: unknown) => void;

export interface IpcRendererLike {
  invoke(channel: string, input: unknown): Promise<unknown>;
  on(channel: string, listener: IpcListener): void;
  removeListener(channel: string, listener: IpcListener): void;
}

function failure(error: DesktopError): HealthResult {
  return { error: DesktopErrorSchema.parse(error), ok: false };
}

type OnboardingFailure = { readonly error: OnboardingError; readonly ok: false };
type CorrelatedOnboardingResult =
  | { readonly ok: true; readonly requestId: string }
  | {
      readonly error: { readonly code: string; readonly requestId?: string };
      readonly ok: false;
    };

const UNKNOWN_REQUEST_ID = '00000000-0000-4000-8000-000000000000';

function requestIdFrom(input: unknown): string {
  if (typeof input !== 'object' || input === null || !('requestId' in input)) {
    return UNKNOWN_REQUEST_ID;
  }
  const candidate = z.uuid().safeParse((input as { requestId?: unknown }).requestId);
  return candidate.success ? candidate.data : UNKNOWN_REQUEST_ID;
}

function onboardingFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): OnboardingFailure {
  return {
    error: OnboardingErrorSchema.parse({ code, recoveryAction: 'retry', requestId }),
    ok: false,
  };
}

function manuscriptFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): ActiveManuscriptResult {
  return {
    error: ManuscriptWorkspaceErrorSchema.parse({ code, requestId }),
    ok: false,
  };
}

async function validateManuscriptInvoke(
  ipcRenderer: IpcRendererLike,
  input: unknown,
): Promise<ActiveManuscriptResult> {
  const request = ReadActiveManuscriptRequestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return manuscriptFailure(requestId, 'INVALID_REQUEST');

  try {
    const result = ActiveManuscriptResultSchema.safeParse(
      await ipcRenderer.invoke(DESKTOP_CHANNELS.readActiveManuscript, request.data),
    );
    if (!result.success) return manuscriptFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return manuscriptFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return manuscriptFailure(requestId, 'INTERNAL_ERROR');
  }
}

function manuscriptSaveFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): SaveActiveManuscriptResult {
  return {
    error: ManuscriptSaveErrorSchema.parse({ code, recoveryAction: 'retry', requestId }),
    ok: false,
  };
}

async function validateManuscriptSaveInvoke(
  ipcRenderer: IpcRendererLike,
  input: unknown,
): Promise<SaveActiveManuscriptResult> {
  const request = SaveActiveManuscriptRequestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return manuscriptSaveFailure(requestId, 'INVALID_REQUEST');

  try {
    const result = SaveActiveManuscriptResultSchema.safeParse(
      await ipcRenderer.invoke(DESKTOP_CHANNELS.saveActiveManuscript, request.data),
    );
    if (!result.success) return manuscriptSaveFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return manuscriptSaveFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return manuscriptSaveFailure(requestId, 'INTERNAL_ERROR');
  }
}

async function validateOnboardingInvoke<TRequest, TResult extends CorrelatedOnboardingResult>(
  ipcRenderer: IpcRendererLike,
  channel: string,
  input: unknown,
  requestSchema: z.ZodType<TRequest>,
  resultSchema: z.ZodType<TResult>,
): Promise<TResult | OnboardingFailure> {
  const request = requestSchema.safeParse(input);
  if (!request.success) return onboardingFailure(requestIdFrom(input), 'INVALID_REQUEST');

  const requestId = requestIdFrom(request.data);
  try {
    const result = resultSchema.safeParse(await ipcRenderer.invoke(channel, request.data));
    if (!result.success) return onboardingFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return onboardingFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return onboardingFailure(requestId, 'INTERNAL_ERROR');
  }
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
    cancelImport(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.cancelImport,
        input,
        CancelImportRequestSchema,
        ImportCancellationResultSchema,
      );
    },
    confirmImport(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.confirmImport,
        input,
        ConfirmImportRequestSchema,
        ProjectOperationResultSchema,
      );
    },
    createProject(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.createProject,
        input,
        CreateProjectRequestSchema,
        ProjectOperationResultSchema,
      );
    },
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
    openProject(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.openProject,
        input,
        OpenProjectRequestSchema,
        ProjectOperationResultSchema,
      );
    },
    openRecentProject(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.openRecentProject,
        input,
        OpenRecentProjectRequestSchema,
        RecentProjectResultSchema,
      );
    },
    previewImport(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.previewImport,
        input,
        PreviewImportRequestSchema,
        ImportPreviewResultSchema,
      );
    },
    readActiveManuscript(input) {
      return validateManuscriptInvoke(ipcRenderer, input);
    },
    saveActiveManuscript(input) {
      return validateManuscriptSaveInvoke(ipcRenderer, input);
    },
    selectDirectory(input) {
      return validateOnboardingInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.selectDirectory,
        input,
        SelectDirectoryRequestSchema,
        DirectorySelectionResultSchema,
      );
    },
    onLifecycleStatus(listener) {
      return subscribeToLifecycleStatus(ipcRenderer, listener);
    },
  };
  return Object.freeze(bridge);
}
