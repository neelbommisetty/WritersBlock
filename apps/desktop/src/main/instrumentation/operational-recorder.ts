import type { DesktopError } from '../../contracts/desktop-api.js';
import type { OnboardingError } from '../../contracts/project-onboarding.js';
import type { ProjectId } from '@writers-block/writing-project-domain';
import type { DesktopOperationalEvent } from './desktop-events.js';
import type { DesktopEventSink } from './json-lines-sink.js';

export interface OperationalAttempt {
  failed(): void;
  succeeded(): void;
}

export interface HealthOperationalAttempt {
  failed(code: DesktopError['code']): void;
  succeeded(): void;
}

export type ProjectOperation = 'create' | 'open' | 'recent';

export interface ProjectOperationalAttempt {
  failed(code: OnboardingError['code'], projectId?: ProjectId): void;
  succeeded(projectId: ProjectId): void;
}

export interface DesktopOperationalRecorder {
  beginHealth(): HealthOperationalAttempt;
  beginProject(operation: ProjectOperation): ProjectOperationalAttempt;
  beginStartup(): OperationalAttempt;
}

export interface DesktopOperationalRecorderDependencies {
  readonly getAppVersion: () => string;
  readonly now?: () => number;
  readonly occurredAt?: () => number;
  readonly sink: DesktopEventSink;
}

function safeDuration(startedAt: number, finishedAt: number): number {
  const duration = finishedAt - startedAt;
  if (!Number.isFinite(duration) || duration < 0) return 0;
  return Math.min(duration, Number.MAX_SAFE_INTEGER);
}

export function createDesktopOperationalRecorder({
  getAppVersion,
  now = () => performance.now(),
  occurredAt = () => Date.now(),
  sink,
}: DesktopOperationalRecorderDependencies): DesktopOperationalRecorder {
  const readNow = (): number => {
    try {
      return now();
    } catch {
      return 0;
    }
  };
  const write = (event: DesktopOperationalEvent): void => {
    try {
      sink.write(event);
    } catch {
      // Operational instrumentation must not change application control flow.
    }
  };

  const commonFields = (startedAt: number) => ({
    appVersion: getAppVersion(),
    durationMs: safeDuration(startedAt, readNow()),
    occurredAt: occurredAt(),
    process: 'main' as const,
    schemaVersion: 1 as const,
  });

  return Object.freeze({
    beginHealth(): HealthOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: DesktopError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.health.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'app:health',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.health.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'app:health',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginProject(operation: ProjectOperation): ProjectOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: OnboardingError['code'], projectId?: ProjectId): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: `desktop.project.${operation}.failed`,
              method: 'INVOKE',
              operation,
              outcome: 'failure',
              ...(projectId === undefined ? {} : { projectId }),
              route: `project:${operation}`,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(projectId: ProjectId): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: `desktop.project.${operation}.succeeded`,
              method: 'INVOKE',
              operation,
              outcome: 'success',
              projectId,
              route: `project:${operation}`,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginStartup(): OperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode: 'STARTUP_FAILED',
              event: 'desktop.startup.failed',
              method: 'BOOT',
              outcome: 'failure',
              route: 'desktop:startup',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.startup.succeeded',
              method: 'BOOT',
              outcome: 'success',
              route: 'desktop:startup',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
  });
}
