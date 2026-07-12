import {
  ArtifactIdSchema,
  ArtifactVersionIdSchema,
  ProjectIdSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DESKTOP_PROTOCOL_VERSION } from './desktop-api.js';

export const MAX_ARTIFACT_VERSION_SUMMARIES = 1_000;

const RequestBaseSchema = z
  .object({
    protocolVersion: z.literal(DESKTOP_PROTOCOL_VERSION),
    requestId: z.uuid(),
  })
  .strict();

const ArtifactVersionSourceSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.enum(['autosave', 'import', 'proposal-acceptance', 'recovery', 'writer-edit']),
    })
    .strict(),
  z
    .object({ sourceOrdinal: z.number().int().positive(), type: z.enum(['restore', 'undo']) })
    .strict(),
]);

export const ArtifactVersionSummarySchema = z
  .object({
    createdAt: TimestampSchema,
    current: z.boolean(),
    ordinal: z.number().int().positive(),
    source: ArtifactVersionSourceSchema,
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

export const ListArtifactVersionsRequestSchema = RequestBaseSchema.extend({
  artifactId: ArtifactIdSchema,
  projectId: ProjectIdSchema,
}).strict();

const ArtifactHistoryErrorCodeSchema = z.enum([
  'ARTIFACT_UNAVAILABLE',
  'INTERNAL_ERROR',
  'INVALID_REQUEST',
  'INVALID_RESPONSE',
  'NO_ACTIVE_PROJECT',
  'PROJECT_NEEDS_REVIEW',
  'RECOVERY_REQUIRED',
  'SAVE_CONFLICT',
  'SOURCE_IS_CURRENT',
  'SOURCE_VERSION_UNAVAILABLE',
  'STALE_PROJECT',
  'STALE_VERSION',
  'UNAUTHORIZED_SENDER',
]);

export const ArtifactHistoryErrorSchema = z
  .object({
    code: ArtifactHistoryErrorCodeSchema,
    recoveryAction: z.enum(['reopen-project', 'retry', 'review-files-and-reopen']),
    requestId: z.uuid().optional(),
  })
  .strict();

export const ListArtifactVersionsErrorSchema = z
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
    recoveryAction: z.enum(['reopen-project', 'retry']),
    requestId: z.uuid().optional(),
  })
  .strict();

export const ListArtifactVersionsResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      requestId: z.uuid(),
      value: z
        .object({
          artifactId: ArtifactIdSchema,
          currentVersionId: ArtifactVersionIdSchema,
          projectId: ProjectIdSchema,
          truncated: z.boolean(),
          versions: z.array(ArtifactVersionSummarySchema).max(MAX_ARTIFACT_VERSION_SUMMARIES),
        })
        .strict(),
    })
    .strict(),
  z.object({ error: ListArtifactVersionsErrorSchema, ok: z.literal(false) }).strict(),
]);

export const RestoreArtifactVersionRequestSchema = RequestBaseSchema.extend({
  artifactId: ArtifactIdSchema,
  expectedCurrentVersionId: ArtifactVersionIdSchema,
  projectId: ProjectIdSchema,
  sourceVersionId: ArtifactVersionIdSchema,
}).strict();

export const RestoreArtifactVersionResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      requestId: z.uuid(),
      value: z
        .object({
          artifactId: ArtifactIdSchema,
          projectId: ProjectIdSchema,
          ordinal: z.number().int().positive(),
          restoredAt: TimestampSchema,
          sourceVersionId: ArtifactVersionIdSchema,
          status: z.literal('restored'),
          versionId: ArtifactVersionIdSchema,
        })
        .strict(),
    })
    .strict(),
  z.object({ error: ArtifactHistoryErrorSchema, ok: z.literal(false) }).strict(),
]);

export type ArtifactHistoryError = z.infer<typeof ArtifactHistoryErrorSchema>;
export type ArtifactVersionSummary = z.infer<typeof ArtifactVersionSummarySchema>;
export type ListArtifactVersionsRequest = z.infer<typeof ListArtifactVersionsRequestSchema>;
export type ListArtifactVersionsResult = z.infer<typeof ListArtifactVersionsResultSchema>;
export type RestoreArtifactVersionRequest = z.infer<typeof RestoreArtifactVersionRequestSchema>;
export type RestoreArtifactVersionResult = z.infer<typeof RestoreArtifactVersionResultSchema>;
