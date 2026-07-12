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
  ProposalDecisionErrorSchema,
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
} from '../contracts/project-onboarding.js';
import { z } from 'zod';
import type { ApplicationService } from './application-service.js';
import type { DesktopOperationalRecorder } from './instrumentation/index.js';
import type { ProjectOnboardingService } from './project-onboarding-service.js';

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

export interface RegisterApplicationIpcOptions {
  ipcMain: IpcMainLike;
  isAuthorizedSender(event: IpcInvokeEventLike): boolean;
  onboarding?: ProjectOnboardingService;
  operationalEvents?: DesktopOperationalRecorder;
  service: ApplicationService;
}

const NOOP_OPERATIONAL_EVENTS: DesktopOperationalRecorder = Object.freeze({
  beginAgentRun: () =>
    Object.freeze({
      cancelled: () => undefined,
      failed: () => undefined,
      succeeded: () => undefined,
    }),
  beginDirectorySelection: () =>
    Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginHealth: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginArtifactList: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginArtifactRead: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginArtifactSave: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginArtifactHistoryList: () =>
    Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginArtifactVersionRestore: () =>
    Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginImportCancel: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginImportConfirm: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginImportPreview: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginProject: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginProposalDecision: () =>
    Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
  beginStartup: () => Object.freeze({ failed: () => undefined, succeeded: () => undefined }),
});

function failure(error: DesktopError): HealthResult {
  return { error: DesktopErrorSchema.parse(error), ok: false };
}

const UNKNOWN_REQUEST_ID = '00000000-0000-4000-8000-000000000000';

function safeRequestId(input: unknown): string {
  if (typeof input !== 'object' || input === null || !('requestId' in input)) {
    return UNKNOWN_REQUEST_ID;
  }
  const parsed = z.uuid().safeParse((input as { readonly requestId?: unknown }).requestId);
  return parsed.success ? parsed.data : UNKNOWN_REQUEST_ID;
}

function onboardingFailure(
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE' | 'UNAUTHORIZED_SENDER',
  requestId?: string,
) {
  return {
    error: OnboardingErrorSchema.parse({
      code,
      recoveryAction: 'retry',
      ...(requestId === undefined ? {} : { requestId }),
    }),
    ok: false as const,
  };
}

function artifactFailure(
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE' | 'UNAUTHORIZED_SENDER',
  requestId?: string,
): Extract<ListProjectArtifactsResult | ReadArtifactResult, { ok: false }> {
  return {
    error: ArtifactWorkspaceErrorSchema.parse({
      code,
      ...(requestId === undefined ? {} : { requestId }),
    }),
    ok: false,
  };
}

function artifactSaveFailure(
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE' | 'UNAUTHORIZED_SENDER',
  requestId?: string,
): SaveArtifactResult {
  return {
    error: ArtifactSaveErrorSchema.parse({
      code,
      recoveryAction: 'retry',
      ...(requestId === undefined ? {} : { requestId }),
    }),
    ok: false,
  };
}

function artifactHistoryFailure<
  T extends ListArtifactVersionsResult | RestoreArtifactVersionResult,
>(
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE' | 'UNAUTHORIZED_SENDER',
  requestId?: string,
): Extract<T, { ok: false }> {
  return {
    error: ArtifactHistoryErrorSchema.parse({
      code,
      recoveryAction: 'retry',
      ...(requestId === undefined ? {} : { requestId }),
    }),
    ok: false,
  } as Extract<T, { ok: false }>;
}

function agentFailure(
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE' | 'UNAUTHORIZED_SENDER',
  requestId?: string,
): Extract<RunAgentResult | CancelAgentResult, { ok: false }> {
  return {
    error: AgentRunErrorSchema.parse({
      code,
      recoveryAction: 'retry',
      ...(requestId === undefined ? {} : { requestId }),
    }),
    ok: false,
  };
}

function proposalDecisionFailure(
  code: 'INTERNAL_ERROR' | 'INVALID_REQUEST' | 'INVALID_RESPONSE' | 'UNAUTHORIZED_SENDER',
  requestId?: string,
): Extract<DecideProposalResult, { ok: false }> {
  return {
    error: ProposalDecisionErrorSchema.parse({
      code,
      recoveryAction: 'retry',
      ...(requestId === undefined ? {} : { requestId }),
    }),
    ok: false,
  };
}

type CorrelatedAgentResult = RunAgentResult | CancelAgentResult;

function registerAgentHandler<TRequest, TResult extends CorrelatedAgentResult>(
  options: RegisterApplicationIpcOptions,
  channel: string,
  requestSchema: z.ZodType<TRequest>,
  resultSchema: z.ZodType<TResult>,
  invoke: (request: TRequest) => Promise<unknown>,
): void {
  options.ipcMain.handle(channel, async (event, input): Promise<unknown> => {
    let authorized = false;
    try {
      authorized = options.isAuthorizedSender(event);
    } catch {
      authorized = false;
    }
    if (!authorized) return agentFailure('UNAUTHORIZED_SENDER');

    const request = requestSchema.safeParse(input);
    if (!request.success) return agentFailure('INVALID_REQUEST', safeRequestId(input));

    const requestId = safeRequestId(request.data);
    try {
      const result = resultSchema.safeParse(await invoke(request.data));
      if (!result.success) return agentFailure('INVALID_RESPONSE', requestId);
      const responseRequestId = result.data.ok
        ? result.data.requestId
        : result.data.error.requestId;
      if (responseRequestId !== requestId) return agentFailure('INVALID_RESPONSE', requestId);
      return result.data;
    } catch {
      return agentFailure('INTERNAL_ERROR', requestId);
    }
  });
}

type CorrelatedOnboardingResult =
  | { readonly ok: true; readonly requestId: string }
  | {
      readonly error: { readonly requestId?: string };
      readonly ok: false;
    };

function registerOnboardingHandler<TRequest, TResult extends CorrelatedOnboardingResult>(
  options: RegisterApplicationIpcOptions,
  channel: string,
  requestSchema: z.ZodType<TRequest>,
  resultSchema: z.ZodType<TResult>,
  invoke: (request: TRequest) => Promise<unknown>,
): void {
  options.ipcMain.handle(channel, async (event, input): Promise<unknown> => {
    let authorized = false;
    try {
      authorized = options.isAuthorizedSender(event);
    } catch {
      authorized = false;
    }
    if (!authorized) return onboardingFailure('UNAUTHORIZED_SENDER');

    const request = requestSchema.safeParse(input);
    if (!request.success) return onboardingFailure('INVALID_REQUEST', safeRequestId(input));

    const requestId = safeRequestId(request.data);
    try {
      const result = resultSchema.safeParse(await invoke(request.data));
      if (!result.success) return onboardingFailure('INVALID_RESPONSE', requestId);
      const responseRequestId = result.data.ok
        ? result.data.requestId
        : result.data.error.requestId;
      if (responseRequestId !== requestId) {
        return onboardingFailure('INVALID_RESPONSE', requestId);
      }
      return result.data;
    } catch {
      return onboardingFailure('INTERNAL_ERROR', requestId);
    }
  });
}

export function registerApplicationIpc(options: RegisterApplicationIpcOptions): () => void {
  registerAgentHandler(
    options,
    DESKTOP_CHANNELS.cancelAgent,
    CancelAgentRequestSchema,
    CancelAgentResultSchema,
    (request) => options.service.cancelAgent(request),
  );
  options.ipcMain.handle(
    DESKTOP_CHANNELS.listArtifactVersions,
    async (event, input): Promise<ListArtifactVersionsResult> => {
      const attempt = (
        options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS
      ).beginArtifactHistoryList();
      const complete = (result: ListArtifactVersionsResult): ListArtifactVersionsResult => {
        if (result.ok) attempt.succeeded(result.value.versions.length, result.value.truncated);
        else attempt.failed(result.error.code);
        return result;
      };
      let authorized = false;
      try {
        authorized = options.isAuthorizedSender(event);
      } catch {
        authorized = false;
      }
      if (!authorized) return complete(artifactHistoryFailure('UNAUTHORIZED_SENDER'));
      const request = ListArtifactVersionsRequestSchema.safeParse(input);
      if (!request.success)
        return complete(artifactHistoryFailure('INVALID_REQUEST', safeRequestId(input)));
      try {
        if (options.service.listArtifactVersions === undefined) {
          return complete(artifactHistoryFailure('INTERNAL_ERROR', request.data.requestId));
        }
        const result = ListArtifactVersionsResultSchema.safeParse(
          await options.service.listArtifactVersions(request.data),
        );
        if (!result.success)
          return complete(artifactHistoryFailure('INVALID_RESPONSE', request.data.requestId));
        const responseRequestId = result.data.ok
          ? result.data.requestId
          : result.data.error.requestId;
        if (responseRequestId !== request.data.requestId) {
          return complete(artifactHistoryFailure('INVALID_RESPONSE', request.data.requestId));
        }
        return complete(result.data);
      } catch {
        return complete(artifactHistoryFailure('INTERNAL_ERROR', request.data.requestId));
      }
    },
  );

  options.ipcMain.handle(
    DESKTOP_CHANNELS.restoreArtifactVersion,
    async (event, input): Promise<RestoreArtifactVersionResult> => {
      const attempt = (
        options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS
      ).beginArtifactVersionRestore();
      const complete = (result: RestoreArtifactVersionResult): RestoreArtifactVersionResult => {
        if (result.ok) attempt.succeeded();
        else attempt.failed(result.error.code);
        return result;
      };
      let authorized = false;
      try {
        authorized = options.isAuthorizedSender(event);
      } catch {
        authorized = false;
      }
      if (!authorized) return complete(artifactHistoryFailure('UNAUTHORIZED_SENDER'));
      const request = RestoreArtifactVersionRequestSchema.safeParse(input);
      if (!request.success)
        return complete(artifactHistoryFailure('INVALID_REQUEST', safeRequestId(input)));
      try {
        if (options.service.restoreArtifactVersion === undefined) {
          return complete(artifactHistoryFailure('INTERNAL_ERROR', request.data.requestId));
        }
        const result = RestoreArtifactVersionResultSchema.safeParse(
          await options.service.restoreArtifactVersion(request.data),
        );
        if (!result.success)
          return complete(artifactHistoryFailure('INVALID_RESPONSE', request.data.requestId));
        const responseRequestId = result.data.ok
          ? result.data.requestId
          : result.data.error.requestId;
        if (responseRequestId !== request.data.requestId) {
          return complete(artifactHistoryFailure('INVALID_RESPONSE', request.data.requestId));
        }
        return complete(result.data);
      } catch {
        return complete(artifactHistoryFailure('INTERNAL_ERROR', request.data.requestId));
      }
    },
  );

  options.ipcMain.handle(
    DESKTOP_CHANNELS.decideProposal,
    async (event, input): Promise<DecideProposalResult> => {
      let authorized = false;
      try {
        authorized = options.isAuthorizedSender(event);
      } catch {
        authorized = false;
      }
      if (!authorized) return proposalDecisionFailure('UNAUTHORIZED_SENDER');
      const request = DecideProposalRequestSchema.safeParse(input);
      if (!request.success) {
        return proposalDecisionFailure('INVALID_REQUEST', safeRequestId(input));
      }
      const attempt = (options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS).beginProposalDecision(
        request.data.action,
      );
      const complete = (result: DecideProposalResult): DecideProposalResult => {
        if (result.ok) attempt.succeeded();
        else attempt.failed(result.error.code);
        return result;
      };
      try {
        const result = DecideProposalResultSchema.safeParse(
          await options.service.decideProposal(request.data),
        );
        if (!result.success) {
          return complete(proposalDecisionFailure('INVALID_RESPONSE', request.data.requestId));
        }
        const responseRequestId = result.data.ok
          ? result.data.requestId
          : result.data.error.requestId;
        if (responseRequestId !== request.data.requestId) {
          return complete(proposalDecisionFailure('INVALID_RESPONSE', request.data.requestId));
        }
        return complete(result.data);
      } catch {
        return complete(proposalDecisionFailure('INTERNAL_ERROR', request.data.requestId));
      }
    },
  );
  registerAgentHandler(
    options,
    DESKTOP_CHANNELS.runAgent,
    RunAgentRequestSchema,
    RunAgentResultSchema,
    (request) => options.service.runAgent(request),
  );

  options.ipcMain.handle(DESKTOP_CHANNELS.health, async (event, input): Promise<HealthResult> => {
    const attempt = (options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS).beginHealth();
    const complete = (result: HealthResult): HealthResult => {
      if (result.ok) attempt.succeeded();
      else attempt.failed(result.error.code);
      return result;
    };

    let isAuthorized = false;
    try {
      isAuthorized = options.isAuthorizedSender(event);
    } catch {
      isAuthorized = false;
    }
    if (!isAuthorized) {
      return complete(
        failure({
          code: 'UNAUTHORIZED_SENDER',
          message: 'The request did not originate from the application window.',
        }),
      );
    }

    const request = HealthRequestSchema.safeParse(input);
    if (!request.success) {
      return complete(
        failure({ code: 'INVALID_REQUEST', message: 'The health request is invalid.' }),
      );
    }

    try {
      const response = HealthResponseSchema.safeParse(await options.service.health(request.data));
      if (!response.success || response.data.requestId !== request.data.requestId) {
        return complete(
          failure({
            code: 'INVALID_RESPONSE',
            message: 'The application returned an invalid health response.',
            requestId: request.data.requestId,
          }),
        );
      }
      return complete({ ok: true, value: response.data });
    } catch {
      return complete(
        failure({
          code: 'INTERNAL_ERROR',
          message: 'The application could not complete the health request.',
          requestId: request.data.requestId,
        }),
      );
    }
  });

  options.ipcMain.handle(
    DESKTOP_CHANNELS.listProjectArtifacts,
    async (event, input): Promise<ListProjectArtifactsResult> => {
      const attempt = (options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS).beginArtifactList();
      const complete = (result: ListProjectArtifactsResult): ListProjectArtifactsResult => {
        if (result.ok) {
          attempt.succeeded(
            result.value.status,
            result.value.status === 'ready' ? result.value.artifacts.length : 0,
          );
        } else attempt.failed(result.error.code);
        return result;
      };
      let isAuthorized = false;
      try {
        isAuthorized = options.isAuthorizedSender(event);
      } catch {
        isAuthorized = false;
      }
      if (!isAuthorized) return complete(artifactFailure('UNAUTHORIZED_SENDER'));

      const request = ListProjectArtifactsRequestSchema.safeParse(input);
      if (!request.success) {
        return complete(artifactFailure('INVALID_REQUEST', safeRequestId(input)));
      }

      try {
        const result = ListProjectArtifactsResultSchema.safeParse(
          await options.service.listProjectArtifacts(request.data),
        );
        if (!result.success) {
          return complete(artifactFailure('INVALID_RESPONSE', request.data.requestId));
        }
        const responseRequestId = result.data.ok
          ? result.data.requestId
          : result.data.error.requestId;
        if (responseRequestId !== request.data.requestId) {
          return complete(artifactFailure('INVALID_RESPONSE', request.data.requestId));
        }
        return complete(result.data);
      } catch {
        return complete(artifactFailure('INTERNAL_ERROR', request.data.requestId));
      }
    },
  );

  options.ipcMain.handle(
    DESKTOP_CHANNELS.readArtifact,
    async (event, input): Promise<ReadArtifactResult> => {
      const attempt = (options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS).beginArtifactRead();
      const complete = (result: ReadArtifactResult): ReadArtifactResult => {
        if (result.ok) attempt.succeeded(result.value.status);
        else attempt.failed(result.error.code);
        return result;
      };
      let isAuthorized = false;
      try {
        isAuthorized = options.isAuthorizedSender(event);
      } catch {
        isAuthorized = false;
      }
      if (!isAuthorized) return complete(artifactFailure('UNAUTHORIZED_SENDER'));

      const request = ReadArtifactRequestSchema.safeParse(input);
      if (!request.success) {
        return complete(artifactFailure('INVALID_REQUEST', safeRequestId(input)));
      }

      try {
        const result = ReadArtifactResultSchema.safeParse(
          await options.service.readArtifact(request.data),
        );
        if (!result.success) {
          return complete(artifactFailure('INVALID_RESPONSE', request.data.requestId));
        }
        const responseRequestId = result.data.ok
          ? result.data.requestId
          : result.data.error.requestId;
        if (responseRequestId !== request.data.requestId) {
          return complete(artifactFailure('INVALID_RESPONSE', request.data.requestId));
        }
        return complete(result.data);
      } catch {
        return complete(artifactFailure('INTERNAL_ERROR', request.data.requestId));
      }
    },
  );

  options.ipcMain.handle(
    DESKTOP_CHANNELS.saveArtifact,
    async (event, input): Promise<SaveArtifactResult> => {
      const attempt = (options.operationalEvents ?? NOOP_OPERATIONAL_EVENTS).beginArtifactSave();
      const complete = (result: SaveArtifactResult): SaveArtifactResult => {
        if (result.ok) attempt.succeeded(result.value.status);
        else attempt.failed(result.error.code);
        return result;
      };

      let isAuthorized = false;
      try {
        isAuthorized = options.isAuthorizedSender(event);
      } catch {
        isAuthorized = false;
      }
      if (!isAuthorized) return complete(artifactSaveFailure('UNAUTHORIZED_SENDER'));

      const request = SaveArtifactRequestSchema.safeParse(input);
      if (!request.success) {
        return complete(artifactSaveFailure('INVALID_REQUEST', safeRequestId(input)));
      }

      try {
        const result = SaveArtifactResultSchema.safeParse(
          await options.service.saveArtifact(request.data),
        );
        if (!result.success) {
          return complete(artifactSaveFailure('INVALID_RESPONSE', request.data.requestId));
        }
        const responseRequestId = result.data.ok
          ? result.data.requestId
          : result.data.error.requestId;
        if (responseRequestId !== request.data.requestId) {
          return complete(artifactSaveFailure('INVALID_RESPONSE', request.data.requestId));
        }
        return complete(result.data);
      } catch {
        return complete(artifactSaveFailure('INTERNAL_ERROR', request.data.requestId));
      }
    },
  );

  if (options.onboarding !== undefined) {
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.cancelImport,
      CancelImportRequestSchema,
      ImportCancellationResultSchema,
      (request) => options.onboarding!.cancelImport(request),
    );
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.confirmImport,
      ConfirmImportRequestSchema,
      ProjectOperationResultSchema,
      (request) => options.onboarding!.confirmImport(request),
    );
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.createProject,
      CreateProjectRequestSchema,
      ProjectOperationResultSchema,
      (request) => options.onboarding!.createProject(request),
    );
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.openProject,
      OpenProjectRequestSchema,
      ProjectOperationResultSchema,
      (request) => options.onboarding!.openProject(request),
    );
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.openRecentProject,
      OpenRecentProjectRequestSchema,
      RecentProjectResultSchema,
      (request) => options.onboarding!.openRecentProject(request),
    );
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.previewImport,
      PreviewImportRequestSchema,
      ImportPreviewResultSchema,
      (request) => options.onboarding!.previewImport(request),
    );
    registerOnboardingHandler(
      options,
      DESKTOP_CHANNELS.selectDirectory,
      SelectDirectoryRequestSchema,
      DirectorySelectionResultSchema,
      (request) => options.onboarding!.selectDirectory(request),
    );
  }

  return () => {
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.cancelAgent);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.decideProposal);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.health);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.listProjectArtifacts);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.listArtifactVersions);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.readArtifact);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.runAgent);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.saveArtifact);
    options.ipcMain.removeHandler(DESKTOP_CHANNELS.restoreArtifactVersion);
    if (options.onboarding === undefined) return;
    for (const channel of [
      DESKTOP_CHANNELS.cancelImport,
      DESKTOP_CHANNELS.confirmImport,
      DESKTOP_CHANNELS.createProject,
      DESKTOP_CHANNELS.openProject,
      DESKTOP_CHANNELS.openRecentProject,
      DESKTOP_CHANNELS.previewImport,
      DESKTOP_CHANNELS.selectDirectory,
    ]) {
      options.ipcMain.removeHandler(channel);
    }
  };
}

export function publishLifecycleStatus(target: StatusTarget, event: LifecycleStatusEvent): void {
  target.send(DESKTOP_CHANNELS.lifecycleStatus, LifecycleStatusEventSchema.parse(event));
}
