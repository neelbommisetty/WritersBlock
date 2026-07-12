import { ProjectIdSchema } from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DesktopErrorSchema } from '../../contracts/desktop-api.js';
import {
  ArtifactSaveErrorSchema,
  ArtifactWorkspaceErrorSchema,
} from '../../contracts/artifact-workspace.js';
import {
  ArtifactHistoryErrorSchema,
  ListArtifactVersionsErrorSchema,
} from '../../contracts/artifact-history.js';
import { OnboardingErrorCodeSchema } from '../../contracts/project-onboarding.js';
import type { ProjectAgentRunErrorCode } from '../agent-runtime/project-agent-runtime.js';
import { ProposalDecisionErrorSchema } from '../../contracts/collaboration.js';

const durationMs = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const occurredAt = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const appVersion = z.string().trim().min(1).max(64);

const projectAgentRunErrorCodes = {
  AUTHENTICATION_FAILED: true,
  CANCELLED: true,
  CONFIGURATION_REQUIRED: true,
  INTERNAL_ERROR: true,
  INVALID_REQUEST: true,
  PERSISTENCE_FAILED: true,
  PROVIDER_RATE_LIMITED: true,
  PROVIDER_RESPONSE_INVALID: true,
  PROVIDER_UNAVAILABLE: true,
  STALE_PROJECT: true,
  TOOL_FAILED: true,
} as const satisfies Record<ProjectAgentRunErrorCode, true>;

const ProjectAgentRunErrorCodeSchema = z.enum(
  Object.keys(projectAgentRunErrorCodes) as [
    ProjectAgentRunErrorCode,
    ...ProjectAgentRunErrorCode[],
  ],
);

const AgentRunSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.agent.run.succeeded'),
    method: z.literal('RUN'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('agent:run'),
    schemaVersion: z.literal(1),
  })
  .strict();

const AgentRunFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: ProjectAgentRunErrorCodeSchema,
    event: z.literal('desktop.agent.run.failed'),
    method: z.literal('RUN'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('agent:run'),
    schemaVersion: z.literal(1),
  })
  .strict();

const AgentRunCancelledEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.agent.run.cancelled'),
    method: z.literal('RUN'),
    occurredAt,
    outcome: z.literal('cancelled'),
    process: z.literal('main'),
    route: z.literal('agent:run'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ProposalDecisionSucceededEventSchema = z
  .object({
    action: z.enum(['accept', 'reject']),
    appVersion,
    durationMs,
    event: z.literal('desktop.proposal.decision.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('proposal:decide'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ProposalDecisionFailedEventSchema = z
  .object({
    action: z.enum(['accept', 'reject']),
    appVersion,
    durationMs,
    errorCode: ProposalDecisionErrorSchema.shape.code,
    event: z.literal('desktop.proposal.decision.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('proposal:decide'),
    schemaVersion: z.literal(1),
  })
  .strict();

const StartupSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.startup.succeeded'),
    method: z.literal('BOOT'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('desktop:startup'),
    schemaVersion: z.literal(1),
  })
  .strict();

const StartupFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: z.literal('STARTUP_FAILED'),
    event: z.literal('desktop.startup.failed'),
    method: z.literal('BOOT'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('desktop:startup'),
    schemaVersion: z.literal(1),
  })
  .strict();

const HealthSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.health.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('app:health'),
    schemaVersion: z.literal(1),
  })
  .strict();

const HealthFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: DesktopErrorSchema.shape.code,
    event: z.literal('desktop.health.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('app:health'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ArtifactListSucceededEventSchema = z
  .object({
    appVersion,
    artifactCount: z.number().int().nonnegative().max(100_000),
    durationMs,
    event: z.literal('desktop.artifact.list.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('workspace:list-artifacts'),
    schemaVersion: z.literal(1),
    state: z.enum(['no-project', 'ready']),
  })
  .strict();

const ArtifactListFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: ArtifactWorkspaceErrorSchema.shape.code,
    event: z.literal('desktop.artifact.list.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('workspace:list-artifacts'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ArtifactReadSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.artifact.read.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('workspace:read-artifact'),
    schemaVersion: z.literal(1),
    state: z.enum(['ready', 'too-large']),
  })
  .strict();

const ArtifactReadFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: ArtifactWorkspaceErrorSchema.shape.code,
    event: z.literal('desktop.artifact.read.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('workspace:read-artifact'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ArtifactSaveSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.artifact.save.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('workspace:save-artifact'),
    schemaVersion: z.literal(1),
    status: z.enum(['saved', 'unchanged']),
  })
  .strict();

const ArtifactSaveFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: ArtifactSaveErrorSchema.shape.code,
    event: z.literal('desktop.artifact.save.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('workspace:save-artifact'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ArtifactHistoryListSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.artifact.history.list.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('workspace:list-artifact-versions'),
    schemaVersion: z.literal(1),
    truncated: z.boolean(),
    versionCount: z.number().int().nonnegative().max(1_000),
  })
  .strict();

const ArtifactHistoryListFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: ListArtifactVersionsErrorSchema.shape.code,
    event: z.literal('desktop.artifact.history.list.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('workspace:list-artifact-versions'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ArtifactVersionRestoreSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.artifact.version.restore.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('workspace:restore-artifact-version'),
    schemaVersion: z.literal(1),
    status: z.literal('restored'),
  })
  .strict();

const ArtifactVersionRestoreFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: ArtifactHistoryErrorSchema.shape.code,
    event: z.literal('desktop.artifact.version.restore.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('workspace:restore-artifact-version'),
    schemaVersion: z.literal(1),
  })
  .strict();

const projectOperation = z.enum(['create', 'open', 'recent']);
const projectRoute = z.enum(['project:create', 'project:open', 'project:recent']);

const ProjectSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.enum([
      'desktop.project.create.succeeded',
      'desktop.project.open.succeeded',
      'desktop.project.recent.succeeded',
    ]),
    method: z.literal('INVOKE'),
    occurredAt,
    operation: projectOperation,
    outcome: z.literal('success'),
    process: z.literal('main'),
    projectId: ProjectIdSchema,
    route: projectRoute,
    schemaVersion: z.literal(1),
  })
  .strict()
  .superRefine((event, context) => {
    if (
      event.event !== `desktop.project.${event.operation}.succeeded` ||
      event.route !== `project:${event.operation}`
    ) {
      context.addIssue({ code: 'custom', message: 'Project operation event mismatch' });
    }
  });

const ProjectFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: OnboardingErrorCodeSchema,
    event: z.enum([
      'desktop.project.create.failed',
      'desktop.project.open.failed',
      'desktop.project.recent.failed',
    ]),
    method: z.literal('INVOKE'),
    occurredAt,
    operation: projectOperation,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    projectId: ProjectIdSchema.optional(),
    route: projectRoute,
    schemaVersion: z.literal(1),
  })
  .strict()
  .superRefine((event, context) => {
    if (
      event.event !== `desktop.project.${event.operation}.failed` ||
      event.route !== `project:${event.operation}`
    ) {
      context.addIssue({ code: 'custom', message: 'Project operation event mismatch' });
    }
  });

const directoryPurpose = z.enum(['create', 'import', 'import-destination', 'open']);

const DirectorySelectionSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.directory.selection.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    purpose: directoryPurpose,
    route: z.literal('project:select-directory'),
    schemaVersion: z.literal(1),
    selected: z.boolean(),
  })
  .strict();

const DirectorySelectionFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: OnboardingErrorCodeSchema,
    event: z.literal('desktop.directory.selection.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    purpose: directoryPurpose,
    route: z.literal('project:select-directory'),
    schemaVersion: z.literal(1),
  })
  .strict();

const importCounts = {
  includedCount: z.number().int().nonnegative().max(100_000),
  issueCount: z.number().int().nonnegative().max(100_000),
  supportedCount: z.number().int().nonnegative().max(100_000),
} as const;

const ImportPreviewSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.import.preview.succeeded'),
    importType: z.literal('directory'),
    ...importCounts,
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('project:preview-import'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ImportConfirmSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.import.confirm.succeeded'),
    importType: z.literal('directory'),
    ...importCounts,
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    projectId: ProjectIdSchema,
    route: z.literal('project:confirm-import'),
    schemaVersion: z.literal(1),
  })
  .strict();

const ImportCancelSucceededEventSchema = z
  .object({
    appVersion,
    cancelled: z.boolean(),
    durationMs,
    event: z.literal('desktop.import.cancel.succeeded'),
    importType: z.literal('directory'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('project:cancel-import'),
    schemaVersion: z.literal(1),
  })
  .strict();

const importOperation = z.enum(['cancel', 'confirm', 'preview']);
const importRoute = z.enum([
  'project:cancel-import',
  'project:confirm-import',
  'project:preview-import',
]);

const ImportFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: OnboardingErrorCodeSchema,
    event: z.enum([
      'desktop.import.cancel.failed',
      'desktop.import.confirm.failed',
      'desktop.import.preview.failed',
    ]),
    importType: z.literal('directory'),
    method: z.literal('INVOKE'),
    occurredAt,
    operation: importOperation,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: importRoute,
    schemaVersion: z.literal(1),
  })
  .strict()
  .superRefine((event, context) => {
    if (
      event.event !== `desktop.import.${event.operation}.failed` ||
      event.route !== `project:${event.operation}-import`
    ) {
      context.addIssue({ code: 'custom', message: 'Import operation event mismatch' });
    }
  });

export const DesktopOperationalEventSchema = z.union([
  AgentRunSucceededEventSchema,
  AgentRunFailedEventSchema,
  AgentRunCancelledEventSchema,
  ProposalDecisionSucceededEventSchema,
  ProposalDecisionFailedEventSchema,
  StartupSucceededEventSchema,
  StartupFailedEventSchema,
  HealthSucceededEventSchema,
  HealthFailedEventSchema,
  ArtifactListSucceededEventSchema,
  ArtifactListFailedEventSchema,
  ArtifactReadSucceededEventSchema,
  ArtifactReadFailedEventSchema,
  ArtifactSaveSucceededEventSchema,
  ArtifactSaveFailedEventSchema,
  ArtifactHistoryListSucceededEventSchema,
  ArtifactHistoryListFailedEventSchema,
  ArtifactVersionRestoreSucceededEventSchema,
  ArtifactVersionRestoreFailedEventSchema,
  ProjectSucceededEventSchema,
  ProjectFailedEventSchema,
  DirectorySelectionSucceededEventSchema,
  DirectorySelectionFailedEventSchema,
  ImportPreviewSucceededEventSchema,
  ImportConfirmSucceededEventSchema,
  ImportCancelSucceededEventSchema,
  ImportFailedEventSchema,
]);

export type DesktopOperationalEvent = z.infer<typeof DesktopOperationalEventSchema>;
