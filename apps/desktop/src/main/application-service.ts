import {
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
  type HealthResponse,
} from '../contracts/desktop-api.js';
import {
  ActiveManuscriptResultSchema,
  type ActiveManuscriptResult,
  type ReadActiveManuscriptRequest,
} from '../contracts/manuscript-workspace.js';
import type { ProjectSession } from './project-session.js';

export interface ApplicationService {
  readActiveManuscript: (request: ReadActiveManuscriptRequest) => Promise<ActiveManuscriptResult>;
  health: (request: HealthRequest) => Promise<HealthResponse>;
}

export interface ApplicationServiceDependencies {
  getAppVersion(): string;
  readonly session: Pick<ProjectSession, 'readActiveManuscript'>;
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
  };
}
