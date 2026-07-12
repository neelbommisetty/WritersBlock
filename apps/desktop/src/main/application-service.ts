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
import { ProjectSessionArtifactError, type ProjectSession } from './project-session.js';
import type {
  ProjectAgentRunInput,
  ProjectAgentRunResult,
} from './agent-runtime/project-agent-runtime-contracts.js';
import type { ProjectAgentRuntime } from './agent-runtime/project-agent-runtime.js';

export interface ApplicationService {
  health: (request: HealthRequest) => Promise<HealthResponse>;
  listProjectArtifacts: (
    request: ListProjectArtifactsRequest,
  ) => Promise<ListProjectArtifactsResult>;
  readArtifact: (request: ReadArtifactRequest) => Promise<ReadArtifactResult>;
  saveArtifact: (request: SaveArtifactRequest) => Promise<SaveArtifactResult>;
}

export interface MainApplicationService extends ApplicationService {
  runProjectAgent: (
    input: ProjectAgentRunInput,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<ProjectAgentRunResult>;
}

export interface ApplicationServiceDependencies {
  getAppVersion(): string;
  readonly agentRuntime: ProjectAgentRuntime;
  readonly session: Pick<ProjectSession, 'listProjectArtifacts' | 'readArtifact' | 'saveArtifact'>;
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

export function createApplicationService(
  dependencies: ApplicationServiceDependencies,
): MainApplicationService {
  return {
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
  };
}
