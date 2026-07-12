import {
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
  type HealthResponse,
} from '../contracts/desktop-api.js';
import {
  ListProjectArtifactsResultSchema,
  ReadArtifactResultSchema,
  SaveArtifactResultSchema,
  type ListProjectArtifactsRequest,
  type ListProjectArtifactsResult,
  type ReadArtifactRequest,
  type ReadArtifactResult,
  type SaveArtifactRequest,
  type SaveArtifactResult,
} from '../contracts/artifact-workspace.js';
import {
  ListArtifactVersionsResultSchema,
  RestoreArtifactVersionResultSchema,
  type ArtifactHistoryError,
  type ListArtifactVersionsRequest,
  type ListArtifactVersionsResult,
  type RestoreArtifactVersionRequest,
  type RestoreArtifactVersionResult,
} from '../contracts/artifact-history.js';
import {
  AgentRunErrorSchema,
  CancelAgentResultSchema,
  DecideProposalResultSchema,
  RunAgentResultSchema,
  type AgentRunError,
  type CancelAgentRequest,
  type CancelAgentResult,
  type DecideProposalRequest,
  type DecideProposalResult,
  type RunAgentRequest,
  type RunAgentResult,
} from '../contracts/collaboration.js';
import { ProjectSessionArtifactError, type ProjectSession } from './project-session.js';
import type {
  ProjectAgentRunInput,
  ProjectAgentRunResult,
} from './agent-runtime/project-agent-runtime-contracts.js';
import {
  ProjectAgentRunError,
  type ProjectAgentRuntime,
} from './agent-runtime/project-agent-runtime.js';

export interface ApplicationService {
  cancelAgent: (request: CancelAgentRequest) => Promise<CancelAgentResult>;
  decideProposal: (request: DecideProposalRequest) => Promise<DecideProposalResult>;
  health: (request: HealthRequest) => Promise<HealthResponse>;
  listProjectArtifacts: (
    request: ListProjectArtifactsRequest,
  ) => Promise<ListProjectArtifactsResult>;
  listArtifactVersions?: (
    request: ListArtifactVersionsRequest,
  ) => Promise<ListArtifactVersionsResult>;
  readArtifact: (request: ReadArtifactRequest) => Promise<ReadArtifactResult>;
  runAgent: (request: RunAgentRequest) => Promise<RunAgentResult>;
  saveArtifact: (request: SaveArtifactRequest) => Promise<SaveArtifactResult>;
  restoreArtifactVersion?: (
    request: RestoreArtifactVersionRequest,
  ) => Promise<RestoreArtifactVersionResult>;
}

export interface MainApplicationService extends ApplicationService {
  cancelActiveAgentRun(): void;
  runProjectAgent: (
    input: ProjectAgentRunInput,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<ProjectAgentRunResult>;
}

interface ActiveAgentRun {
  readonly controller: AbortController;
  readonly projectId: RunAgentRequest['projectId'];
  readonly requestId: RunAgentRequest['requestId'];
}

export interface ApplicationServiceDependencies {
  getAppVersion(): string;
  readonly agentRuntime: ProjectAgentRuntime;
  readonly session: Pick<ProjectSession, 'listProjectArtifacts' | 'readArtifact' | 'saveArtifact'> &
    Partial<
      Pick<ProjectSession, 'decideProposal' | 'listArtifactVersions' | 'restoreArtifactVersion'>
    >;
}

function recoveryAction(code: ProjectSessionArtifactError['code']) {
  if (code === 'PROJECT_NEEDS_REVIEW') return 'review-files-and-reopen' as const;
  if (
    code === 'ARTIFACT_UNAVAILABLE' ||
    code === 'RECOVERY_REQUIRED' ||
    code === 'SAVE_CONFLICT' ||
    code === 'STALE_PROJECT' ||
    code === 'STALE_VERSION'
  ) {
    return 'reopen-project' as const;
  }
  return 'retry' as const;
}

function agentRecoveryAction(code: AgentRunError['code']): AgentRunError['recoveryAction'] {
  if (code === 'AUTHENTICATION_FAILED' || code === 'CONFIGURATION_REQUIRED') {
    return 'configure-provider';
  }
  if (code === 'STALE_PROJECT') return 'reopen-project';
  return 'retry';
}

function agentFailure(
  requestId: string,
  code: AgentRunError['code'],
): Extract<RunAgentResult, { ok: false }> {
  return {
    error: AgentRunErrorSchema.parse({
      code,
      recoveryAction: agentRecoveryAction(code),
      requestId,
    }),
    ok: false,
  };
}

function proposalDecisionRecoveryAction(code: ProjectSessionArtifactError['code']) {
  if (code === 'STALE_PROPOSAL') return 'regenerate-proposal' as const;
  if (
    code === 'NO_ACTIVE_PROJECT' ||
    code === 'PROJECT_NEEDS_REVIEW' ||
    code === 'RECOVERY_REQUIRED' ||
    code === 'STALE_PROJECT'
  ) {
    return 'reopen-project' as const;
  }
  if (code === 'PROPOSAL_ALREADY_DECIDED' || code === 'PROPOSAL_NOT_ACCEPTABLE') {
    return 'none' as const;
  }
  return 'retry' as const;
}

function proposalDecisionErrorCode(error: unknown) {
  if (!(error instanceof ProjectSessionArtifactError)) return 'INTERNAL_ERROR' as const;
  switch (error.code) {
    case 'NO_ACTIVE_PROJECT':
    case 'PROJECT_NEEDS_REVIEW':
    case 'PROPOSAL_ALREADY_DECIDED':
    case 'PROPOSAL_NOT_ACCEPTABLE':
    case 'PROPOSAL_NOT_FOUND':
    case 'RECOVERY_REQUIRED':
    case 'STALE_PROJECT':
    case 'STALE_PROPOSAL':
      return error.code;
    default:
      return 'INTERNAL_ERROR' as const;
  }
}

function artifactHistoryRecoveryAction(code: ArtifactHistoryError['code']) {
  if (code === 'PROJECT_NEEDS_REVIEW') return 'review-files-and-reopen' as const;
  if (
    code === 'ARTIFACT_UNAVAILABLE' ||
    code === 'NO_ACTIVE_PROJECT' ||
    code === 'RECOVERY_REQUIRED' ||
    code === 'SOURCE_VERSION_UNAVAILABLE' ||
    code === 'STALE_PROJECT' ||
    code === 'STALE_VERSION'
  ) {
    return 'reopen-project' as const;
  }
  return 'retry' as const;
}

function artifactHistoryErrorCode(error: unknown): ArtifactHistoryError['code'] {
  if (!(error instanceof ProjectSessionArtifactError)) return 'INTERNAL_ERROR';
  switch (error.code) {
    case 'ARTIFACT_UNAVAILABLE':
    case 'NO_ACTIVE_PROJECT':
    case 'PROJECT_NEEDS_REVIEW':
    case 'RECOVERY_REQUIRED':
    case 'SAVE_CONFLICT':
    case 'SOURCE_IS_CURRENT':
    case 'SOURCE_VERSION_UNAVAILABLE':
    case 'STALE_PROJECT':
    case 'STALE_VERSION':
      return error.code;
    default:
      return 'INTERNAL_ERROR';
  }
}

export function createApplicationService(
  dependencies: ApplicationServiceDependencies,
): MainApplicationService {
  let activeAgentRun: ActiveAgentRun | undefined;

  return {
    cancelActiveAgentRun() {
      activeAgentRun?.controller.abort();
    },
    cancelAgent(request) {
      const active = activeAgentRun;
      const matches =
        active !== undefined &&
        active.projectId === request.projectId &&
        active.requestId === request.targetRequestId;
      if (matches) active.controller.abort();
      return Promise.resolve(
        CancelAgentResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: {
            status: matches ? 'cancel-requested' : 'not-active',
            targetRequestId: request.targetRequestId,
          },
        }),
      );
    },
    async decideProposal(request) {
      try {
        if (dependencies.session.decideProposal === undefined) throw new Error('Unavailable');
        return DecideProposalResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: await dependencies.session.decideProposal({
            action: request.action,
            projectId: request.projectId,
            proposalId: request.proposalId,
            ...(request.action === 'reject' ? { reason: request.reason } : {}),
          }),
        });
      } catch (error) {
        const code = proposalDecisionErrorCode(error);
        return DecideProposalResultSchema.parse({
          error: {
            code,
            recoveryAction: proposalDecisionRecoveryAction(code),
            requestId: request.requestId,
          },
          ok: false,
        });
      }
    },
    health(request) {
      return Promise.resolve({
        appVersion: dependencies.getAppVersion(),
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: request.requestId,
        status: 'ok',
      });
    },
    listProjectArtifacts(request) {
      try {
        return Promise.resolve(
          ListProjectArtifactsResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: dependencies.session.listProjectArtifacts(),
          }),
        );
      } catch {
        return Promise.resolve(
          ListProjectArtifactsResultSchema.parse({
            error: { code: 'INTERNAL_ERROR', requestId: request.requestId },
            ok: false,
          }),
        );
      }
    },
    listArtifactVersions(request) {
      try {
        if (dependencies.session.listArtifactVersions === undefined) throw new Error('Unavailable');
        return Promise.resolve(
          ListArtifactVersionsResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: dependencies.session.listArtifactVersions({
              artifactId: request.artifactId,
              projectId: request.projectId,
            }),
          }),
        );
      } catch (error) {
        const code = artifactHistoryErrorCode(error);
        return Promise.resolve(
          ListArtifactVersionsResultSchema.parse({
            error: {
              code,
              recoveryAction: artifactHistoryRecoveryAction(code),
              requestId: request.requestId,
            },
            ok: false,
          }),
        );
      }
    },
    readArtifact(request) {
      try {
        return Promise.resolve(
          ReadArtifactResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: dependencies.session.readArtifact({
              artifactId: request.artifactId,
              projectId: request.projectId,
            }),
          }),
        );
      } catch (error) {
        const code = error instanceof ProjectSessionArtifactError ? error.code : 'INTERNAL_ERROR';
        return Promise.resolve(
          ReadArtifactResultSchema.parse({
            error: { code, requestId: request.requestId },
            ok: false,
          }),
        );
      }
    },
    runProjectAgent(input, options) {
      return dependencies.agentRuntime.run(input, options);
    },
    async runAgent(request) {
      if (activeAgentRun !== undefined) {
        return agentFailure(request.requestId, 'RUN_IN_PROGRESS');
      }
      const controller = new AbortController();
      const operation: ActiveAgentRun = {
        controller,
        projectId: request.projectId,
        requestId: request.requestId,
      };
      activeAgentRun = operation;
      try {
        const result = await dependencies.agentRuntime.run(
          {
            instruction: request.instruction,
            mode: request.mode,
            projectId: request.projectId,
            sources:
              request.context === null
                ? []
                : [{ ...request.context, category: 'selected-text' as const }],
          },
          { signal: controller.signal },
        );
        return RunAgentResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: {
            assistantMessageId: result.assistantMessageId,
            citations: result.citations.map((citation) => ({
              artifactId: citation.artifact.artifactId,
              artifactTitle: citation.artifactTitle,
              range: citation.artifact.range,
              versionId: citation.artifact.versionId,
            })),
            conversationId: result.conversationId,
            kind: result.kind,
            ...(result.kind === 'proposal' ? { proposal: result.proposal } : {}),
            runId: result.runId,
            status: 'completed',
            text: result.text,
          },
        });
      } catch (error) {
        const code =
          controller.signal.aborted === true
            ? 'CANCELLED'
            : error instanceof ProjectAgentRunError
              ? error.code
              : 'INTERNAL_ERROR';
        return agentFailure(request.requestId, code);
      } finally {
        if (activeAgentRun === operation) activeAgentRun = undefined;
      }
    },
    async saveArtifact(request) {
      try {
        return SaveArtifactResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: await dependencies.session.saveArtifact({
            artifactId: request.artifactId,
            baseVersionId: request.baseVersionId,
            content: request.content,
            projectId: request.projectId,
          }),
        });
      } catch (error) {
        const code = error instanceof ProjectSessionArtifactError ? error.code : 'INTERNAL_ERROR';
        return SaveArtifactResultSchema.parse({
          error: {
            code,
            recoveryAction: recoveryAction(code),
            requestId: request.requestId,
          },
          ok: false,
        });
      }
    },
    async restoreArtifactVersion(request) {
      try {
        if (dependencies.session.restoreArtifactVersion === undefined)
          throw new Error('Unavailable');
        return RestoreArtifactVersionResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: await dependencies.session.restoreArtifactVersion({
            artifactId: request.artifactId,
            expectedCurrentVersionId: request.expectedCurrentVersionId,
            projectId: request.projectId,
            sourceVersionId: request.sourceVersionId,
          }),
        });
      } catch (error) {
        const code = artifactHistoryErrorCode(error);
        return RestoreArtifactVersionResultSchema.parse({
          error: {
            code,
            recoveryAction: artifactHistoryRecoveryAction(code),
            requestId: request.requestId,
          },
          ok: false,
        });
      }
    },
  };
}
