import type { DesktopError } from '../../contracts/desktop-api.js';
import type {
  ArtifactSaveError,
  ArtifactSnapshot,
  ArtifactWorkspaceError,
  ProjectArtifactInventoryState,
  SaveArtifactValue,
} from '../../contracts/artifact-workspace.js';
import type {
  ArtifactHistoryError,
  ListArtifactVersionsResult,
} from '../../contracts/artifact-history.js';
import type { OnboardingError } from '../../contracts/project-onboarding.js';
import type { ProjectId } from '@writers-block/writing-project-domain';
import type { ProjectAgentRunErrorCode } from '../agent-runtime/project-agent-runtime.js';
import type { ProposalDecisionError } from '../../contracts/collaboration.js';
import type { DesktopOperationalEvent } from './desktop-events.js';
import type { DesktopEventSink } from './json-lines-sink.js';

export interface OperationalAttempt {
  failed(): void;
  succeeded(): void;
}

export interface AgentRunOperationalAttempt {
  cancelled(): void;
  failed(code: ProjectAgentRunErrorCode): void;
  succeeded(): void;
}

export interface HealthOperationalAttempt {
  failed(code: DesktopError['code']): void;
  succeeded(): void;
}

export interface ArtifactListOperationalAttempt {
  failed(code: ArtifactWorkspaceError['code']): void;
  succeeded(state: ProjectArtifactInventoryState['status'], artifactCount: number): void;
}

export interface ArtifactReadOperationalAttempt {
  failed(code: ArtifactWorkspaceError['code']): void;
  succeeded(state: ArtifactSnapshot['status']): void;
}

export interface ArtifactSaveOperationalAttempt {
  failed(code: ArtifactSaveError['code']): void;
  succeeded(status: SaveArtifactValue['status']): void;
}

export interface ArtifactHistoryListOperationalAttempt {
  failed(code: Extract<ListArtifactVersionsResult, { ok: false }>['error']['code']): void;
  succeeded(versionCount: number, truncated: boolean): void;
}

export interface ArtifactVersionRestoreOperationalAttempt {
  failed(code: ArtifactHistoryError['code']): void;
  succeeded(): void;
}

export interface ProposalDecisionOperationalAttempt {
  failed(code: ProposalDecisionError['code']): void;
  succeeded(): void;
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
  beginAgentRun(): AgentRunOperationalAttempt;
  beginDirectorySelection(purpose: DirectorySelectionPurpose): DirectorySelectionOperationalAttempt;
  beginHealth(): HealthOperationalAttempt;
  beginArtifactList(): ArtifactListOperationalAttempt;
  beginArtifactRead(): ArtifactReadOperationalAttempt;
  beginArtifactSave(): ArtifactSaveOperationalAttempt;
  beginArtifactHistoryList(): ArtifactHistoryListOperationalAttempt;
  beginArtifactVersionRestore(): ArtifactVersionRestoreOperationalAttempt;
  beginImportCancel(): ImportCancelOperationalAttempt;
  beginImportConfirm(): ImportConfirmOperationalAttempt;
  beginImportPreview(): ImportPreviewOperationalAttempt;
  beginProposalDecision(action: 'accept' | 'reject'): ProposalDecisionOperationalAttempt;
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
    beginAgentRun(): AgentRunOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        cancelled(): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.agent.run.cancelled',
              method: 'RUN',
              outcome: 'cancelled',
              route: 'agent:run',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        failed(errorCode: ProjectAgentRunErrorCode): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.agent.run.failed',
              method: 'RUN',
              outcome: 'failure',
              route: 'agent:run',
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
              event: 'desktop.agent.run.succeeded',
              method: 'RUN',
              outcome: 'success',
              route: 'agent:run',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginArtifactHistoryList(): ArtifactHistoryListOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(
          errorCode: Extract<ListArtifactVersionsResult, { ok: false }>['error']['code'],
        ): void {
          if (completed) return;
          completed = true;
          write({
            ...commonFields(startedAt),
            errorCode,
            event: 'desktop.artifact.history.list.failed',
            method: 'INVOKE',
            outcome: 'failure',
            route: 'workspace:list-artifact-versions',
          });
        },
        succeeded(versionCount: number, truncated: boolean): void {
          if (completed) return;
          completed = true;
          write({
            ...commonFields(startedAt),
            event: 'desktop.artifact.history.list.succeeded',
            method: 'INVOKE',
            outcome: 'success',
            route: 'workspace:list-artifact-versions',
            truncated,
            versionCount,
          });
        },
      });
    },
    beginArtifactVersionRestore(): ArtifactVersionRestoreOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ArtifactHistoryError['code']): void {
          if (completed) return;
          completed = true;
          write({
            ...commonFields(startedAt),
            errorCode,
            event: 'desktop.artifact.version.restore.failed',
            method: 'INVOKE',
            outcome: 'failure',
            route: 'workspace:restore-artifact-version',
          });
        },
        succeeded(): void {
          if (completed) return;
          completed = true;
          write({
            ...commonFields(startedAt),
            event: 'desktop.artifact.version.restore.succeeded',
            method: 'INVOKE',
            outcome: 'success',
            route: 'workspace:restore-artifact-version',
            status: 'restored',
          });
        },
      });
    },
    beginProposalDecision(action: 'accept' | 'reject'): ProposalDecisionOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ProposalDecisionError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              action,
              errorCode,
              event: 'desktop.proposal.decision.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'proposal:decide',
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
              action,
              event: 'desktop.proposal.decision.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'proposal:decide',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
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
    beginArtifactList(): ArtifactListOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ArtifactWorkspaceError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.artifact.list.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'workspace:list-artifacts',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(state: ProjectArtifactInventoryState['status'], artifactCount: number): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              artifactCount,
              event: 'desktop.artifact.list.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'workspace:list-artifacts',
              state,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginArtifactRead(): ArtifactReadOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ArtifactWorkspaceError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.artifact.read.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'workspace:read-artifact',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(state: ArtifactSnapshot['status']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.artifact.read.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'workspace:read-artifact',
              state,
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
      });
    },
    beginArtifactSave(): ArtifactSaveOperationalAttempt {
      const startedAt = readNow();
      let completed = false;
      return Object.freeze({
        failed(errorCode: ArtifactSaveError['code']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              errorCode,
              event: 'desktop.artifact.save.failed',
              method: 'INVOKE',
              outcome: 'failure',
              route: 'workspace:save-artifact',
            });
          } catch {
            // Version or clock adapters are contained like sink failures.
          }
        },
        succeeded(status: SaveArtifactValue['status']): void {
          if (completed) return;
          completed = true;
          try {
            write({
              ...commonFields(startedAt),
              event: 'desktop.artifact.save.succeeded',
              method: 'INVOKE',
              outcome: 'success',
              route: 'workspace:save-artifact',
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
