import type { DesktopError } from '../../contracts/desktop-api.js';
import type {
  ActiveManuscriptState,
  ManuscriptSaveError,
  ManuscriptWorkspaceError,
  SaveActiveManuscriptValue,
} from '../../contracts/manuscript-workspace.js';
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

export interface ManuscriptSnapshotOperationalAttempt {
  failed(code: ManuscriptWorkspaceError['code']): void;
  succeeded(state: ActiveManuscriptState['status']): void;
}

export interface ManuscriptSaveOperationalAttempt {
  failed(code: ManuscriptSaveError['code']): void;
  succeeded(status: SaveActiveManuscriptValue['status']): void;
}

export type ProjectOperation = 'create' | 'open' | 'recent';

export interface ProjectOperationalAttempt {
  failed(code: OnboardingError['code'], projectId?: ProjectId): void;
  succeeded(projectId: ProjectId): void;
}

export type DirectorySelectionPurpose = 'create' | 'import' | 'import-destination' | 'open';

export interface DirectorySelectionOperationalAttempt {
  failed(code: OnboardingError['code']): void;
  succeeded(selected: boolean): void;
}

export interface ImportCounts {
  readonly included: number;
  readonly issues: number;
  readonly supported: number;
}

export interface ImportPreviewOperationalAttempt {
  failed(code: OnboardingError['code']): void;
  succeeded(counts: ImportCounts): void;
}

export interface ImportConfirmOperationalAttempt {
  failed(code: OnboardingError['code']): void;
  succeeded(projectId: ProjectId, counts: ImportCounts): void;
}

export interface ImportCancelOperationalAttempt {
  failed(code: OnboardingError['code']): void;
  succeeded(cancelled: boolean): void;
}

export interface DesktopOperationalRecorder {
  beginDirectorySelection(purpose: DirectorySelectionPurpose): DirectorySelectionOperationalAttempt;
  beginHealth(): HealthOperationalAttempt;
  beginManuscriptSnapshot(): ManuscriptSnapshotOperationalAttempt;
  beginManuscriptSave(): ManuscriptSaveOperationalAttempt;
  beginImportCancel(): ImportCancelOperationalAttempt;
  beginImportConfirm(): ImportConfirmOperationalAttempt;
  beginImportPreview(): ImportPreviewOperationalAttempt;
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
    beginDirectorySelection(
      purpose: DirectorySelectionPurpose,
    ): DirectorySelectionOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: OnboardingError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.directory.selection.failed',
              method: 'INVOKE',
              outcome: 'failure',
              purpose,
              route: 'project:select-directory',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(selected: boolean): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.directory.selection.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              purpose,
              route: 'project:select-directory',
              selected,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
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
    beginManuscriptSnapshot(): ManuscriptSnapshotOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ManuscriptWorkspaceError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.manuscript.snapshot.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'workspace:read-active-manuscript',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(state: ActiveManuscriptState['status']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.manuscript.snapshot.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'workspace:read-active-manuscript',
              state,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginManuscriptSave(): ManuscriptSaveOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ManuscriptSaveError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.manuscript.save.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'workspace:save-active-manuscript',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(status: SaveActiveManuscriptValue['status']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.manuscript.save.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'workspace:save-active-manuscript',
              status,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginImportCancel(): ImportCancelOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: OnboardingError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.import.cancel.failed',
              importType: 'directory',
              method: 'INVOKE',
              operation: 'cancel',
              outcome: 'failure',
              route: 'project:cancel-import',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(cancelled: boolean): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              cancelled,
              event: 'desktop.import.cancel.succeeded',
              importType: 'directory',
              method: 'INVOKE',
              outcome: 'success',
              route: 'project:cancel-import',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginImportConfirm(): ImportConfirmOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: OnboardingError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.import.confirm.failed',
              importType: 'directory',
              method: 'INVOKE',
              operation: 'confirm',
              outcome: 'failure',
              route: 'project:confirm-import',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(projectId: ProjectId, counts: ImportCounts): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.import.confirm.succeeded',
              importType: 'directory',
              includedCount: counts.included,
              issueCount: counts.issues,
              method: 'INVOKE',
              outcome: 'success',
              projectId,
              route: 'project:confirm-import',
              supportedCount: counts.supported,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginImportPreview(): ImportPreviewOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: OnboardingError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.import.preview.failed',
              importType: 'directory',
              method: 'INVOKE',
              operation: 'preview',
              outcome: 'failure',
              route: 'project:preview-import',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(counts: ImportCounts): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.import.preview.succeeded',
              importType: 'directory',
              includedCount: counts.included,
              issueCount: counts.issues,
              method: 'INVOKE',
              outcome: 'success',
              route: 'project:preview-import',
              supportedCount: counts.supported,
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
