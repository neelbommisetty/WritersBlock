import {
  ProjectIdSchema,
  ProjectRelativeMarkdownPathSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DESKTOP_PROTOCOL_VERSION } from './desktop-api.js';

const RequestIdSchema = z.uuid();
const ProtocolVersionSchema = z.literal(DESKTOP_PROTOCOL_VERSION);
const BoundedNameSchema = z.string().trim().min(1).max(240);
const BoundedDescriptionSchema = z.string().trim().max(4_000).nullable();
const SafeDisplayLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine(
    (value) =>
      !value.includes('/') &&
      !value.includes('\\') &&
      [...value].every((character) => {
        const code = character.codePointAt(0);
        return code !== undefined && code >= 32 && code !== 127;
      }),
  );

export const DestinationDirectoryNameSchema = SafeDisplayLabelSchema.refine(
  (value) =>
    value !== '.' &&
    value !== '..' &&
    value.toLowerCase() !== '.writersblock' &&
    !/[<>:"|?*]/u.test(value) &&
    !/[. ]$/u.test(value) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu.test(value),
);

export const DirectoryGrantIdSchema = z.uuid().brand<'DirectoryGrantId'>();
export const ImportPreviewIdSchema = z.uuid().brand<'ImportPreviewId'>();
export const ImportItemIdSchema = z.uuid().brand<'ImportItemId'>();

export const OnboardingRecoveryActionSchema = z.enum([
  'choose-another-folder',
  'open-published-project',
  'retry',
  'review-files',
  'update-app',
]);

export const OnboardingErrorCodeSchema = z.enum([
  'DESTINATION_EXISTS',
  'DIRECTORY_UNAVAILABLE',
  'IMPORT_CANCELLED',
  'IMPORT_CONFLICT',
  'IMPORT_PUBLISHED',
  'INTERNAL_ERROR',
  'INVALID_REQUEST',
  'INVALID_RESPONSE',
  'PROJECT_CORRUPT',
  'PROJECT_INVALID',
  'PROJECT_LOCKED',
  'PROJECT_NEWER',
  'SOURCE_INVALID',
  'UNAUTHORIZED_SENDER',
]);

const CorrelatedOnboardingErrorSchema = z
  .object({
    code: OnboardingErrorCodeSchema.exclude(['UNAUTHORIZED_SENDER']),
    recoveryAction: OnboardingRecoveryActionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

const UnauthorizedOnboardingErrorSchema = z
  .object({
    code: z.literal('UNAUTHORIZED_SENDER'),
    recoveryAction: OnboardingRecoveryActionSchema,
    requestId: RequestIdSchema.optional(),
  })
  .strict();

export const OnboardingErrorSchema = z.union([
  CorrelatedOnboardingErrorSchema,
  UnauthorizedOnboardingErrorSchema,
]);

export const ProjectSummarySchema = z
  .object({
    artifactCount: z.number().int().nonnegative().max(100_000),
    description: BoundedDescriptionSchema,
    id: ProjectIdSchema,
    missingArtifactCount: z.number().int().nonnegative().max(100_000),
    name: BoundedNameSchema,
    reconciliationStatus: z.enum(['clean', 'needs-review', 'reconciled']),
    startupStatus: z.enum(['normal', 'restored']),
    updatedAt: TimestampSchema,
  })
  .strict();

export const DirectorySelectionSchema = z
  .object({
    displayName: SafeDisplayLabelSchema,
    grantId: DirectoryGrantIdSchema,
  })
  .strict();

const OnboardingRequestBaseSchema = z
  .object({
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

export const SelectDirectoryRequestSchema = OnboardingRequestBaseSchema.extend({
  purpose: z.enum(['create', 'import', 'import-destination', 'open']),
}).strict();

export const CreateProjectRequestSchema = OnboardingRequestBaseSchema.extend({
  description: BoundedDescriptionSchema,
  directoryGrantId: DirectoryGrantIdSchema,
  name: BoundedNameSchema,
}).strict();

export const OpenProjectRequestSchema = OnboardingRequestBaseSchema.extend({
  directoryGrantId: DirectoryGrantIdSchema,
}).strict();

export const OpenRecentProjectRequestSchema = OnboardingRequestBaseSchema;

export const PreviewImportRequestSchema = OnboardingRequestBaseSchema.extend({
  directoryGrantId: DirectoryGrantIdSchema,
}).strict();

export const ImportArtifactTypeKeySchema = z.enum([
  'character-notes',
  'manuscript',
  'outline',
  'other',
  'research',
  'world-notes',
]);

export const ImportUncertaintySchema = z.enum([
  'ambiguous-type',
  'duplicate-content',
  'duplicate-target-path',
  'empty-file',
  'plain-text-conversion',
]);

export const ImportPreviewItemSchema = z
  .object({
    artifactType: ImportArtifactTypeKeySchema,
    id: ImportItemIdSchema,
    included: z.boolean(),
    order: z.number().int().nonnegative().max(100_000),
    sourceKind: z.enum(['markdown', 'plain-text']),
    sourceLabel: SafeDisplayLabelSchema,
    targetRelativePath: ProjectRelativeMarkdownPathSchema,
    title: BoundedNameSchema,
    uncertainties: z.array(ImportUncertaintySchema).max(8),
  })
  .strict();

export const ImportPreviewIssueCodeSchema = z.enum([
  'duplicate-content',
  'empty-file',
  'empty-source',
  'file-inaccessible',
  'invalid-utf8',
  'oversize-file',
  'portable-path-collision',
  'scan-limit-exceeded',
  'unsafe-entry',
  'unsupported-file',
]);

export const ImportPreviewIssueSchema = z
  .object({
    code: ImportPreviewIssueCodeSchema,
    sourceLabels: z.array(SafeDisplayLabelSchema).max(8),
  })
  .strict();

export const ImportPreviewSchema = z
  .object({
    counts: z
      .object({
        included: z.number().int().nonnegative().max(100_000),
        issues: z.number().int().nonnegative().max(100_000),
        supported: z.number().int().nonnegative().max(100_000),
      })
      .strict(),
    items: z.array(ImportPreviewItemSchema).max(5_000),
    issues: z.array(ImportPreviewIssueSchema).max(5_000),
    previewId: ImportPreviewIdSchema,
    source: DirectorySelectionSchema,
  })
  .strict();

export const ImportCorrectionSchema = ImportPreviewItemSchema.pick({
  artifactType: true,
  id: true,
  included: true,
  order: true,
  targetRelativePath: true,
  title: true,
}).strict();

export const ConfirmImportRequestSchema = OnboardingRequestBaseSchema.extend({
  corrections: z.array(ImportCorrectionSchema).max(5_000),
  destinationName: DestinationDirectoryNameSchema,
  destinationGrantId: DirectoryGrantIdSchema,
  previewId: ImportPreviewIdSchema,
  projectDescription: BoundedDescriptionSchema,
  projectName: BoundedNameSchema,
}).strict();

export const CancelImportRequestSchema = OnboardingRequestBaseSchema.extend({
  targetRequestId: RequestIdSchema,
}).strict();

export const ImportCancellationSchema = z
  .object({
    cancelled: z.boolean(),
  })
  .strict();

function resultSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), requestId: RequestIdSchema, value }).strict(),
    z.object({ error: OnboardingErrorSchema, ok: z.literal(false) }).strict(),
  ]);
}

export const DirectorySelectionResultSchema = resultSchema(DirectorySelectionSchema.nullable());
export const ProjectOperationResultSchema = resultSchema(ProjectSummarySchema);
export const RecentProjectResultSchema = resultSchema(ProjectSummarySchema.nullable());
export const ImportPreviewResultSchema = resultSchema(ImportPreviewSchema);
export const ImportCancellationResultSchema = resultSchema(ImportCancellationSchema);

export type CancelImportRequest = z.infer<typeof CancelImportRequestSchema>;
export type ConfirmImportRequest = z.infer<typeof ConfirmImportRequestSchema>;
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;
export type DirectorySelectionResult = z.infer<typeof DirectorySelectionResultSchema>;
export type DirectoryGrantId = z.infer<typeof DirectoryGrantIdSchema>;
export type ImportPreview = z.infer<typeof ImportPreviewSchema>;
export type ImportPreviewResult = z.infer<typeof ImportPreviewResultSchema>;
export type ImportCancellationResult = z.infer<typeof ImportCancellationResultSchema>;
export type OnboardingError = z.infer<typeof OnboardingErrorSchema>;
export type OpenProjectRequest = z.infer<typeof OpenProjectRequestSchema>;
export type OpenRecentProjectRequest = z.infer<typeof OpenRecentProjectRequestSchema>;
export type PreviewImportRequest = z.infer<typeof PreviewImportRequestSchema>;
export type ProjectOperationResult = z.infer<typeof ProjectOperationResultSchema>;
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;
export type RecentProjectResult = z.infer<typeof RecentProjectResultSchema>;
export type SelectDirectoryRequest = z.infer<typeof SelectDirectoryRequestSchema>;
