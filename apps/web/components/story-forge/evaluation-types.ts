import { z } from 'zod';

/**
 * Status of a pillar evaluation.
 */
export const PillarStatusSchema = z.enum(['worksWell', 'partially', 'missing']);

export type PillarStatus = z.infer<typeof PillarStatusSchema>;

/**
 * Breakdown for a single pillar evaluation.
 */
export const PillarBreakdownSchema = z
  .object({
    status: PillarStatusSchema,
    rationale: z.string().min(1, 'Rationale is required'),
    tip: z.string().nullable().optional(),
  })
  .strict();

export type PillarBreakdown = z.infer<typeof PillarBreakdownSchema>;

/**
 * Complete adherence breakdown with all three pillars.
 */
export const AdherenceBreakdownSchema = z
  .object({
    genre: PillarBreakdownSchema,
    plotPoint: PillarBreakdownSchema,
    worldSetting: PillarBreakdownSchema,
  })
  .strict();

export type AdherenceBreakdown = z.infer<typeof AdherenceBreakdownSchema>;

/**
 * Next step suggestion with bucket category and tip.
 */
export const NextStepSuggestionSchema = z
  .object({
    bucket: z.string().min(1, 'Bucket is required'),
    tip: z.string().min(1, 'Tip is required'),
  })
  .strict();

export type NextStepSuggestion = z.infer<typeof NextStepSuggestionSchema>;

