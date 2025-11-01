import { z } from 'zod';

export const WritingSessionIdSchema = z
  .string({ required_error: 'Session id is required.' })
  .trim()
  .min(1, 'Session id is required.');

export const WritingSessionStatusSchema = z.enum(['IN_PROGRESS', 'COMPLETED', 'ARCHIVED']);

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(jsonValueSchema),
  ]),
);

export const UpdateWritingSessionSchema = z
  .object({
    storySparkHistoryId: z
      .string()
      .trim()
      .min(1, 'storySparkHistoryId cannot be empty.')
      .optional()
      .or(z.literal(null)),
    title: z.string().optional().or(z.literal(null)),
    status: WritingSessionStatusSchema.optional(),
    includePromptAdherence: z.boolean().optional(),
    content: jsonValueSchema.optional().or(z.literal(null)),
    plainText: z.string().optional().or(z.literal(null)),
  })
  .strict()
  .refine(
    (value) =>
      value.storySparkHistoryId !== undefined ||
      value.title !== undefined ||
      value.status !== undefined ||
      value.includePromptAdherence !== undefined ||
      value.content !== undefined ||
      value.plainText !== undefined,
    'At least one field must be provided.',
  );

export const EvaluateWritingSessionSchema = z
  .object({
    includePromptAdherence: z.boolean().optional(),
  })
  .strict();

export type UpdateWritingSessionPayload = z.infer<typeof UpdateWritingSessionSchema>;
export type EvaluateWritingSessionPayload = z.infer<typeof EvaluateWritingSessionSchema>;
