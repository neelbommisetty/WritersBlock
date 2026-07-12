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

export const DirectoryGrantIdSchema = z.uuid().brand<'DirectoryGrantId'>();
export const ImportPreviewIdSchema = z.uuid().brand<'ImportPreviewId'>();
export const ImportItemIdSchema = z.uuid().brand<'ImportItemId'>();

export const OnboardingRecoveryActionSchema = z.enum([
  'choose-another-folder',
  'retry',
  'review-files',
  'update-app',
]);

export const OnboardingErrorSchema = z
  .object({
    code: z.enum([
      'DESTINATION_EXISTS',
      'DIRECTORY_UNAVAILABLE',
      'IMPORT_CONFLICT',
      'INTERNAL_ERROR',
      'PROJECT_CORRUPT',
      'PROJECT_INVALID',
      'PROJECT_LOCKED',
      'PROJECT_NEWER',
      'SOURCE_INVALID',
    ]),
    recoveryAction: OnboardingRecoveryActionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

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
  purpose: z.enum(['create', 'import', 'open']),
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
  destinationGrantId: DirectoryGrantIdSchema,
  previewId: ImportPreviewIdSchema,
  projectDescription: BoundedDescriptionSchema,
  projectName: BoundedNameSchema,
}).strict();

function resultSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), value }).strict(),
    z.object({ error: OnboardingErrorSchema, ok: z.literal(false) }).strict(),
  ]);
}

export const DirectorySelectionResultSchema = resultSchema(DirectorySelectionSchema.nullable());
export const ProjectOperationResultSchema = resultSchema(ProjectSummarySchema);
export const RecentProjectResultSchema = resultSchema(ProjectSummarySchema.nullable());
export const ImportPreviewResultSchema = resultSchema(ImportPreviewSchema);

export type DirectoryGrantId = z.infer<typeof DirectoryGrantIdSchema>;
export type ImportPreview = z.infer<typeof ImportPreviewSchema>;
export type OnboardingError = z.infer<typeof OnboardingErrorSchema>;
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;
