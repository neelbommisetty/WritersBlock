import {
  ArtifactIdSchema,
  ArtifactTypeSchema,
  ArtifactVersionIdSchema,
  TextRangeSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

export const MAX_TOOL_ARTIFACTS = 200;
export const MAX_TOOL_READ_CHARACTERS = 20_000;
export const MAX_TOOL_SEARCH_RESULTS = 20;
export const MAX_TOOL_SNIPPET_CHARACTERS = 500;

const ArtifactTypeKeySchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);

export const ListProjectArtifactsToolInputSchema = z
  .object({
    artifactTypeKey: ArtifactTypeKeySchema.optional(),
    limit: z.number().int().positive().max(MAX_TOOL_ARTIFACTS).optional(),
  })
  .strict();

const ToolArtifactIdentitySchema = z
  .object({
    artifactId: ArtifactIdSchema,
    artifactType: ArtifactTypeSchema,
    availability: z.enum(['missing', 'present']),
    title: z.string().trim().min(1).max(240),
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

export const ListProjectArtifactsToolOutputSchema = z
  .object({
    artifacts: z.array(ToolArtifactIdentitySchema).max(MAX_TOOL_ARTIFACTS),
    truncated: z.boolean(),
  })
  .strict();

export const ReadProjectArtifactToolInputSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    range: TextRangeSchema.optional(),
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

export const ReadProjectArtifactToolOutputSchema = ToolArtifactIdentitySchema.extend({
  range: TextRangeSchema,
  text: z.string().max(MAX_TOOL_READ_CHARACTERS),
  totalUtf16Length: z.number().int().nonnegative(),
  truncated: z.boolean(),
}).strict();

export const SearchProjectToolInputSchema = z
  .object({
    artifactTypeKey: ArtifactTypeKeySchema.optional(),
    limit: z.number().int().positive().max(MAX_TOOL_SEARCH_RESULTS).optional(),
    query: z.string().trim().min(1).max(256),
  })
  .strict();

const SearchProjectResultSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    matchRange: TextRangeSchema,
    snippet: z.string().max(MAX_TOOL_SNIPPET_CHARACTERS),
    snippetRange: TextRangeSchema,
    title: z.string().trim().min(1).max(240),
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

export const SearchProjectToolOutputSchema = z
  .object({
    results: z.array(SearchProjectResultSchema).max(MAX_TOOL_SEARCH_RESULTS),
    truncated: z.boolean(),
  })
  .strict();

export type ListProjectArtifactsToolInput = z.infer<typeof ListProjectArtifactsToolInputSchema>;
export type ListProjectArtifactsToolOutput = z.infer<typeof ListProjectArtifactsToolOutputSchema>;
export type ReadProjectArtifactToolInput = z.infer<typeof ReadProjectArtifactToolInputSchema>;
export type ReadProjectArtifactToolOutput = z.infer<typeof ReadProjectArtifactToolOutputSchema>;
export type SearchProjectToolInput = z.infer<typeof SearchProjectToolInputSchema>;
export type SearchProjectToolOutput = z.infer<typeof SearchProjectToolOutputSchema>;
