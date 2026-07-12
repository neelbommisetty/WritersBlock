import { z } from 'zod';

import type {
  CancelImportRequest,
  ConfirmImportRequest,
  CreateProjectRequest,
  DirectorySelectionResult,
  ImportCancellationResult,
  ImportPreviewResult,
  OpenProjectRequest,
  OpenRecentProjectRequest,
  PreviewImportRequest,
  ProjectOperationResult,
  RecentProjectResult,
  SelectDirectoryRequest,
} from './project-onboarding.js';
import type {
  ListProjectArtifactsRequest,
  ListProjectArtifactsResult,
  ReadArtifactRequest,
  ReadArtifactResult,
  SaveArtifactRequest,
  SaveArtifactResult,
} from './artifact-workspace.js';
import type {
  CancelAgentRequest,
  CancelAgentResult,
  DecideProposalRequest,
  DecideProposalResult,
  RunAgentRequest,
  RunAgentResult,
} from './collaboration.js';
import type {
  ListArtifactVersionsRequest,
  ListArtifactVersionsResult,
  RestoreArtifactVersionRequest,
  RestoreArtifactVersionResult,
} from './artifact-history.js';

export const DESKTOP_PROTOCOL_VERSION = 1 as const;

export const DESKTOP_CHANNELS = {
  cancelAgent: 'agent:cancel',
  decideProposal: 'proposal:decide',
  cancelImport: 'project:cancel-import',
  confirmImport: 'project:confirm-import',
  createProject: 'project:create',
  health: 'app:health',
  lifecycleStatus: 'app:lifecycle-status',
  openProject: 'project:open',
  openRecentProject: 'project:open-recent',
  previewImport: 'project:preview-import',
  listProjectArtifacts: 'workspace:list-artifacts',
  listArtifactVersions: 'workspace:list-artifact-versions',
  readArtifact: 'workspace:read-artifact',
  runAgent: 'agent:run',
  saveArtifact: 'workspace:save-artifact',
  restoreArtifactVersion: 'workspace:restore-artifact-version',
  selectDirectory: 'project:select-directory',
} as const;

const RequestIdSchema = z.uuid();
const ProtocolVersionSchema = z.literal(DESKTOP_PROTOCOL_VERSION);

export const HealthRequestSchema = z
  .object({
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

export const HealthResponseSchema = z
  .object({
    appVersion: z.string().trim().min(1).max(64),
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
    status: z.literal('ok'),
  })
  .strict();

export const DesktopErrorSchema = z
  .object({
    code: z.enum(['INVALID_REQUEST', 'UNAUTHORIZED_SENDER', 'INVALID_RESPONSE', 'INTERNAL_ERROR']),
    message: z.string().trim().min(1).max(160),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

export const HealthResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      value: HealthResponseSchema,
    })
    .strict(),
  z
    .object({
      error: DesktopErrorSchema,
      ok: z.literal(false),
    })
    .strict(),
]);

export const LifecycleStatusEventSchema = z
  .object({
    occurredAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    protocolVersion: ProtocolVersionSchema,
    status: z.enum(['ready', 'closing']),
  })
  .strict();

export type HealthRequest = z.infer<typeof HealthRequestSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type DesktopError = z.infer<typeof DesktopErrorSchema>;
export type HealthResult = z.infer<typeof HealthResultSchema>;
export type LifecycleStatusEvent = z.infer<typeof LifecycleStatusEventSchema>;

export interface DesktopApi {
  cancelAgent(request: CancelAgentRequest): Promise<CancelAgentResult>;
  decideProposal(request: DecideProposalRequest): Promise<DecideProposalResult>;
  cancelImport(request: CancelImportRequest): Promise<ImportCancellationResult>;
  confirmImport(request: ConfirmImportRequest): Promise<ProjectOperationResult>;
  createProject(request: CreateProjectRequest): Promise<ProjectOperationResult>;
  health(request: HealthRequest): Promise<HealthResult>;
  openProject(request: OpenProjectRequest): Promise<ProjectOperationResult>;
  openRecentProject(request: OpenRecentProjectRequest): Promise<RecentProjectResult>;
  previewImport(request: PreviewImportRequest): Promise<ImportPreviewResult>;
  listProjectArtifacts(request: ListProjectArtifactsRequest): Promise<ListProjectArtifactsResult>;
  listArtifactVersions(request: ListArtifactVersionsRequest): Promise<ListArtifactVersionsResult>;
  readArtifact(request: ReadArtifactRequest): Promise<ReadArtifactResult>;
  runAgent(request: RunAgentRequest): Promise<RunAgentResult>;
  saveArtifact(request: SaveArtifactRequest): Promise<SaveArtifactResult>;
  restoreArtifactVersion(
    request: RestoreArtifactVersionRequest,
  ): Promise<RestoreArtifactVersionResult>;
  selectDirectory(request: SelectDirectoryRequest): Promise<DirectorySelectionResult>;
  onLifecycleStatus(listener: (event: LifecycleStatusEvent) => void): () => void;
}
