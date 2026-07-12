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
  ArtifactSaveErrorSchema,
  ArtifactWorkspaceErrorSchema,
  ListProjectArtifactsRequestSchema,
  ListProjectArtifactsResultSchema,
  ReadArtifactRequestSchema,
  ReadArtifactResultSchema,
  SaveArtifactRequestSchema,
  SaveArtifactResultSchema,
  type ListProjectArtifactsResult,
  type ReadArtifactResult,
  type SaveArtifactResult,
} from '../contracts/artifact-workspace.js';
import {
  ArtifactHistoryErrorSchema,
  ListArtifactVersionsRequestSchema,
  ListArtifactVersionsResultSchema,
  RestoreArtifactVersionRequestSchema,
  RestoreArtifactVersionResultSchema,
  type ListArtifactVersionsResult,
  type RestoreArtifactVersionResult,
} from '../contracts/artifact-history.js';
import {
  AgentRunErrorSchema,
  CancelAgentRequestSchema,
  CancelAgentResultSchema,
  DecideProposalRequestSchema,
  DecideProposalResultSchema,
  RunAgentRequestSchema,
  RunAgentResultSchema,
  type CancelAgentResult,
  type DecideProposalResult,
  type RunAgentResult,
} from '../contracts/collaboration.js';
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

function artifactFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): Extract<ListProjectArtifactsResult | ReadArtifactResult, { ok: false }> {
  return {
    error: ArtifactWorkspaceErrorSchema.parse({ code, requestId }),
    ok: false,
  };
}

async function validateArtifactListInvoke(
  ipcRenderer: IpcRendererLike,
  input: unknown,
): Promise<ListProjectArtifactsResult> {
  const request = ListProjectArtifactsRequestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return artifactFailure(requestId, 'INVALID_REQUEST');

  try {
    const result = ListProjectArtifactsResultSchema.safeParse(
      await ipcRenderer.invoke(DESKTOP_CHANNELS.listProjectArtifacts, request.data),
    );
    if (!result.success) return artifactFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return artifactFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return artifactFailure(requestId, 'INTERNAL_ERROR');
  }
}

async function validateArtifactReadInvoke(
  ipcRenderer: IpcRendererLike,
  input: unknown,
): Promise<ReadArtifactResult> {
  const request = ReadArtifactRequestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return artifactFailure(requestId, 'INVALID_REQUEST');

  try {
    const result = ReadArtifactResultSchema.safeParse(
      await ipcRenderer.invoke(DESKTOP_CHANNELS.readArtifact, request.data),
    );
    if (!result.success) return artifactFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return artifactFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return artifactFailure(requestId, 'INTERNAL_ERROR');
  }
}

function artifactSaveFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): SaveArtifactResult {
  return {
    error: ArtifactSaveErrorSchema.parse({ code, recoveryAction: 'retry', requestId }),
    ok: false,
  };
}

function artifactHistoryFailure<
  T extends ListArtifactVersionsResult | RestoreArtifactVersionResult,
>(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): Extract<T, { ok: false }> {
  return {
    error: ArtifactHistoryErrorSchema.parse({ code, recoveryAction: 'retry', requestId }),
    ok: false,
  } as Extract<T, { ok: false }>;
}

async function validateArtifactHistoryInvoke<
  TRequest,
  TResult extends ListArtifactVersionsResult | RestoreArtifactVersionResult,
>(
  ipcRenderer: IpcRendererLike,
  channel: string,
  input: unknown,
  requestSchema: z.ZodType<TRequest>,
  resultSchema: z.ZodType<TResult>,
): Promise<TResult> {
  const request = requestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return artifactHistoryFailure<TResult>(requestId, 'INVALID_REQUEST');
  try {
    const result = resultSchema.safeParse(await ipcRenderer.invoke(channel, request.data));
    if (!result.success) return artifactHistoryFailure<TResult>(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const unauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!unauthorized && responseRequestId !== requestId) {
      return artifactHistoryFailure<TResult>(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return artifactHistoryFailure<TResult>(requestId, 'INTERNAL_ERROR');
  }
}

function agentFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): Extract<RunAgentResult | CancelAgentResult, { ok: false }> {
  return {
    error: AgentRunErrorSchema.parse({ code, recoveryAction: 'retry', requestId }),
    ok: false,
  };
}

function proposalDecisionFailure(
  requestId: string,
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE',
): DecideProposalResult {
  return {
    error: { code, recoveryAction: 'retry', requestId },
    ok: false,
  };
}

async function validateProposalDecisionInvoke(
  ipcRenderer: IpcRendererLike,
  input: unknown,
): Promise<DecideProposalResult> {
  const request = DecideProposalRequestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return proposalDecisionFailure(requestId, 'INVALID_REQUEST');
  try {
    const result = DecideProposalResultSchema.safeParse(
      await ipcRenderer.invoke(DESKTOP_CHANNELS.decideProposal, request.data),
    );
    if (!result.success) return proposalDecisionFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const unauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!unauthorized && responseRequestId !== requestId) {
      return proposalDecisionFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return proposalDecisionFailure(requestId, 'INTERNAL_ERROR');
  }
}

async function validateAgentInvoke<TRequest, TResult extends RunAgentResult | CancelAgentResult>(
  ipcRenderer: IpcRendererLike,
  channel: string,
  input: unknown,
  requestSchema: z.ZodType<TRequest>,
  resultSchema: z.ZodType<TResult>,
): Promise<TResult | Extract<RunAgentResult | CancelAgentResult, { ok: false }>> {
  const request = requestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return agentFailure(requestId, 'INVALID_REQUEST');

  try {
    const result = resultSchema.safeParse(await ipcRenderer.invoke(channel, request.data));
    if (!result.success) return agentFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return agentFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return agentFailure(requestId, 'INTERNAL_ERROR');
  }
}

async function validateArtifactSaveInvoke(
  ipcRenderer: IpcRendererLike,
  input: unknown,
): Promise<SaveArtifactResult> {
  const request = SaveArtifactRequestSchema.safeParse(input);
  const requestId = requestIdFrom(input);
  if (!request.success) return artifactSaveFailure(requestId, 'INVALID_REQUEST');

  try {
    const result = SaveArtifactResultSchema.safeParse(
      await ipcRenderer.invoke(DESKTOP_CHANNELS.saveArtifact, request.data),
    );
    if (!result.success) return artifactSaveFailure(requestId, 'INVALID_RESPONSE');
    const responseRequestId = result.data.ok ? result.data.requestId : result.data.error.requestId;
    const isUncorrelatedUnauthorized =
      !result.data.ok &&
      result.data.error.code === 'UNAUTHORIZED_SENDER' &&
      responseRequestId === undefined;
    if (!isUncorrelatedUnauthorized && responseRequestId !== requestId) {
      return artifactSaveFailure(requestId, 'INVALID_RESPONSE');
    }
    return result.data;
  } catch {
    return artifactSaveFailure(requestId, 'INTERNAL_ERROR');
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
    cancelAgent(input) {
      return validateAgentInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.cancelAgent,
        input,
        CancelAgentRequestSchema,
        CancelAgentResultSchema,
      );
    },
    decideProposal(input) {
      return validateProposalDecisionInvoke(ipcRenderer, input);
    },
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
    listProjectArtifacts(input) {
      return validateArtifactListInvoke(ipcRenderer, input);
    },
    listArtifactVersions(input) {
      return validateArtifactHistoryInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.listArtifactVersions,
        input,
        ListArtifactVersionsRequestSchema,
        ListArtifactVersionsResultSchema,
      );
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
    readArtifact(input) {
      return validateArtifactReadInvoke(ipcRenderer, input);
    },
    runAgent(input) {
      return validateAgentInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.runAgent,
        input,
        RunAgentRequestSchema,
        RunAgentResultSchema,
      );
    },
    saveArtifact(input) {
      return validateArtifactSaveInvoke(ipcRenderer, input);
    },
    restoreArtifactVersion(input) {
      return validateArtifactHistoryInvoke(
        ipcRenderer,
        DESKTOP_CHANNELS.restoreArtifactVersion,
        input,
        RestoreArtifactVersionRequestSchema,
        RestoreArtifactVersionResultSchema,
      );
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
