import {
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
  type HealthResponse,
} from '../contracts/desktop-api.js';

export interface ApplicationService {
  health: (request: HealthRequest) => Promise<HealthResponse>;
}

export interface ApplicationServiceDependencies {
  getAppVersion(): string;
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
  };
}
