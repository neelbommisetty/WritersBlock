import {
  ArtifactIdSchema,
  ArtifactTypeSchema,
  ArtifactVersionIdSchema,
  ProjectIdSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DESKTOP_PROTOCOL_VERSION } from './desktop-api.js';

export const MAX_RENDERER_ARTIFACT_CHARACTERS = 4 * 1024 * 1024;
export const MAX_RENDERER_ARTIFACTS = 100_000;

const RequestIdSchema = z.uuid();
const ProtocolVersionSchema = z.literal(DESKTOP_PROTOCOL_VERSION);

const RequestBaseSchema = z
  .object({
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

export const ListProjectArtifactsRequestSchema = RequestBaseSchema;

const ProjectArtifactSummarySchema = z
  .object({
    artifactId: ArtifactIdSchema,
    artifactType: ArtifactTypeSchema,
    availability: z.enum(['missing', 'present']),
    title: z.string().trim().min(1).max(240),
  })
  .strict();

export const ProjectArtifactInventoryStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('no-project') }).strict(),
  z
    .object({
      artifacts: z.array(ProjectArtifactSummarySchema).max(MAX_RENDERER_ARTIFACTS),
      projectId: ProjectIdSchema,
      projectState: z.enum(['needs-review', 'ready']),
      status: z.literal('ready'),
    })
    .strict(),
]);

export const ReadArtifactRequestSchema = RequestBaseSchema.extend({
  artifactId: ArtifactIdSchema,
  projectId: ProjectIdSchema,
}).strict();

const ArtifactIdentitySchema = z
  .object({
    artifactId: ArtifactIdSchema,
    artifactType: ArtifactTypeSchema,
    availability: z.enum(['missing', 'present']),
    projectId: ProjectIdSchema,
    projectState: z.enum(['needs-review', 'ready']),
    title: z.string().trim().min(1).max(240),
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

export const ArtifactSnapshotSchema = z.discriminatedUnion('status', [
  ArtifactIdentitySchema.extend({ status: z.literal('too-large') }).strict(),
  ArtifactIdentitySchema.extend({
    content: z.string().max(MAX_RENDERER_ARTIFACT_CHARACTERS),
    status: z.literal('ready'),
  }).strict(),
]);

export const ArtifactWorkspaceErrorSchema = z
  .object({
    code: z.enum([
      'ARTIFACT_UNAVAILABLE',
      'INTERNAL_ERROR',
      'INVALID_REQUEST',
      'INVALID_RESPONSE',
      'NO_ACTIVE_PROJECT',
      'STALE_PROJECT',
      'UNAUTHORIZED_SENDER',
    ]),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

function workspaceResultSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), requestId: RequestIdSchema, value }).strict(),
    z.object({ error: ArtifactWorkspaceErrorSchema, ok: z.literal(false) }).strict(),
  ]);
}

export const ListProjectArtifactsResultSchema = workspaceResultSchema(
  ProjectArtifactInventoryStateSchema,
);
export const ReadArtifactResultSchema = workspaceResultSchema(ArtifactSnapshotSchema);

export const SaveArtifactRequestSchema = RequestBaseSchema.extend({
  artifactId: ArtifactIdSchema,
  baseVersionId: ArtifactVersionIdSchema,
  content: z.string().max(MAX_RENDERER_ARTIFACT_CHARACTERS),
  projectId: ProjectIdSchema,
}).strict();

export const ArtifactSaveErrorSchema = z
  .object({
    code: z.enum([
      'ARTIFACT_UNAVAILABLE',
      'INTERNAL_ERROR',
      'INVALID_REQUEST',
      'INVALID_RESPONSE',
      'NO_ACTIVE_PROJECT',
      'PROJECT_NEEDS_REVIEW',
      'RECOVERY_REQUIRED',
      'SAVE_CONFLICT',
      'STALE_PROJECT',
      'STALE_VERSION',
      'UNAUTHORIZED_SENDER',
    ]),
    recoveryAction: z.enum(['reopen-project', 'retry', 'review-files-and-reopen']),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

export const SaveArtifactResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      requestId: RequestIdSchema,
      value: z
        .object({
          artifactId: ArtifactIdSchema,
          projectId: ProjectIdSchema,
          savedAt: TimestampSchema,
          status: z.enum(['saved', 'unchanged']),
          versionId: ArtifactVersionIdSchema,
        })
        .strict(),
    })
    .strict(),
  z.object({ error: ArtifactSaveErrorSchema, ok: z.literal(false) }).strict(),
]);

export type ArtifactSaveError = z.infer<typeof ArtifactSaveErrorSchema>;
export type ArtifactSnapshot = z.infer<typeof ArtifactSnapshotSchema>;
export type ArtifactWorkspaceError = z.infer<typeof ArtifactWorkspaceErrorSchema>;
export type ListProjectArtifactsRequest = z.infer<typeof ListProjectArtifactsRequestSchema>;
export type ListProjectArtifactsResult = z.infer<typeof ListProjectArtifactsResultSchema>;
export type ProjectArtifactInventoryState = z.infer<typeof ProjectArtifactInventoryStateSchema>;
export type ReadArtifactRequest = z.infer<typeof ReadArtifactRequestSchema>;
export type ReadArtifactResult = z.infer<typeof ReadArtifactResultSchema>;
export type SaveArtifactRequest = z.infer<typeof SaveArtifactRequestSchema>;
export type SaveArtifactResult = z.infer<typeof SaveArtifactResultSchema>;
export type SaveArtifactValue = Extract<SaveArtifactResult, { ok: true }>['value'];
