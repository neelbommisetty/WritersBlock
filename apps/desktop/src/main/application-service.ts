import {
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
  type HealthResponse,
} from '../contracts/desktop-api.js';
import {
  ActiveManuscriptResultSchema,
  SaveActiveManuscriptResultSchema,
  type ActiveManuscriptResult,
  type ReadActiveManuscriptRequest,
  type SaveActiveManuscriptRequest,
  type SaveActiveManuscriptResult,
} from '../contracts/manuscript-workspace.js';
import { ProjectSessionSaveError, type ProjectSession } from './project-session.js';

export interface ApplicationService {
  health: (request: HealthRequest) => Promise<HealthResponse>;
  readActiveManuscript: (request: ReadActiveManuscriptRequest) => Promise<ActiveManuscriptResult>;
  saveActiveManuscript: (
    request: SaveActiveManuscriptRequest,
  ) => Promise<SaveActiveManuscriptResult>;
}

export interface ApplicationServiceDependencies {
  getAppVersion(): string;
  readonly session: Pick<ProjectSession, 'readActiveManuscript' | 'saveActiveManuscript'>;
}

function recoveryAction(code: ProjectSessionSaveError['code']) {
  if (code === 'PROJECT_NEEDS_REVIEW') return 'review-files-and-reopen' as const;
  if (
    code === 'MANUSCRIPT_UNAVAILABLE' ||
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
): ApplicationService {
  return {
    health(request) {
      return Promise.resolve({
        appVersion: dependencies.getAppVersion(),
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: request.requestId,
        status: 'ok',
      });
    },
    readActiveManuscript(request) {
      try {
        return Promise.resolve(
          ActiveManuscriptResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: dependencies.session.readActiveManuscript(),
          }),
        );
      } catch {
        return Promise.resolve(
          ActiveManuscriptResultSchema.parse({
            error: { code: 'INTERNAL_ERROR', requestId: request.requestId },
            ok: false,
          }),
        );
      }
    },
    async saveActiveManuscript(request) {
      try {
        return SaveActiveManuscriptResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: await dependencies.session.saveActiveManuscript({
            artifactId: request.artifactId,
            baseVersionId: request.baseVersionId,
            content: request.content,
            projectId: request.projectId,
          }),
        });
      } catch (error) {
        const code = error instanceof ProjectSessionSaveError ? error.code : 'INTERNAL_ERROR';
        return SaveActiveManuscriptResultSchema.parse({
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
