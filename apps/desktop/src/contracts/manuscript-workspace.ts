import {
  ArtifactIdSchema,
  ArtifactVersionIdSchema,
  ProjectIdSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DESKTOP_PROTOCOL_VERSION } from './desktop-api.js';

export const MAX_RENDERER_MANUSCRIPT_CHARACTERS = 4 * 1024 * 1024;

const RequestIdSchema = z.uuid();
const ProtocolVersionSchema = z.literal(DESKTOP_PROTOCOL_VERSION);

export const ReadActiveManuscriptRequestSchema = z
  .object({
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

const ActiveManuscriptIdentitySchema = z
  .object({
    artifactId: ArtifactIdSchema,
    projectId: ProjectIdSchema,
    title: z.string().trim().min(1).max(240),
  })
  .strict();

export const ActiveManuscriptStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('no-project') }).strict(),
  z.object({ status: z.literal('no-manuscript') }).strict(),
  ActiveManuscriptIdentitySchema.extend({
    availability: z.enum(['missing', 'present']),
    projectState: z.enum(['needs-review', 'ready']),
    status: z.literal('too-large'),
    versionId: ArtifactVersionIdSchema,
  }).strict(),
  ActiveManuscriptIdentitySchema.extend({
    availability: z.enum(['missing', 'present']),
    content: z.string().max(MAX_RENDERER_MANUSCRIPT_CHARACTERS),
    projectState: z.enum(['needs-review', 'ready']),
    status: z.literal('ready'),
    versionId: ArtifactVersionIdSchema,
  }).strict(),
]);

export const ManuscriptWorkspaceErrorSchema = z
  .object({
    code: z.enum(['INTERNAL_ERROR', 'INVALID_REQUEST', 'INVALID_RESPONSE', 'UNAUTHORIZED_SENDER']),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

export const ActiveManuscriptResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      requestId: RequestIdSchema,
      value: ActiveManuscriptStateSchema,
    })
    .strict(),
  z
    .object({
      error: ManuscriptWorkspaceErrorSchema,
      ok: z.literal(false),
    })
    .strict(),
]);

export const SaveActiveManuscriptRequestSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    baseVersionId: ArtifactVersionIdSchema,
    content: z.string().max(MAX_RENDERER_MANUSCRIPT_CHARACTERS),
    projectId: ProjectIdSchema,
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

export const ManuscriptSaveErrorSchema = z
  .object({
    code: z.enum([
      'INTERNAL_ERROR',
      'INVALID_REQUEST',
      'INVALID_RESPONSE',
      'MANUSCRIPT_UNAVAILABLE',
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

export const SaveActiveManuscriptResultSchema = z.discriminatedUnion('ok', [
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
  z
    .object({
      error: ManuscriptSaveErrorSchema,
      ok: z.literal(false),
    })
    .strict(),
]);

export type ActiveManuscriptResult = z.infer<typeof ActiveManuscriptResultSchema>;
export type ActiveManuscriptState = z.infer<typeof ActiveManuscriptStateSchema>;
export type ManuscriptWorkspaceError = z.infer<typeof ManuscriptWorkspaceErrorSchema>;
export type ReadActiveManuscriptRequest = z.infer<typeof ReadActiveManuscriptRequestSchema>;
export type ManuscriptSaveError = z.infer<typeof ManuscriptSaveErrorSchema>;
export type SaveActiveManuscriptRequest = z.infer<typeof SaveActiveManuscriptRequestSchema>;
export type SaveActiveManuscriptResult = z.infer<typeof SaveActiveManuscriptResultSchema>;
export type SaveActiveManuscriptValue = Extract<SaveActiveManuscriptResult, { ok: true }>['value'];
