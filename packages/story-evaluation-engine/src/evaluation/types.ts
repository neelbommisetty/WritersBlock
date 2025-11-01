import { z } from 'zod';

/**
 * Story spark context for evaluation.
 * Contains genre, plot point, and world setting information without API-specific concerns.
 */
export interface EvaluationContext {
  readonly genre: {
    readonly id: string;
    readonly name: string;
    readonly description: string;
  };
  readonly plotPoint: {
    readonly id: string;
    readonly plotPoint: string;
    readonly premise: string;
    readonly conflict?: string;
    readonly novelty?: 'traditional' | 'novel';
  };
  readonly worldSetting: {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly worldTime?: string;
    readonly scale?: string;
    readonly worldType?: string;
    readonly novelty?: 'traditional' | 'novel';
  };
}

/**
 * Draft content for evaluation.
 * Contains plain text and optional rich text representation.
 */
export interface DraftContent {
  readonly plainText: string;
  readonly richText?: unknown;
}

/**
 * Status of a pillar evaluation.
 */
export const PillarStatusSchema = z.enum(['worksWell', 'partially', 'missing']);

export type PillarStatus = z.infer<typeof PillarStatusSchema>;

/**
 * Breakdown for a single pillar evaluation.
 * Note: tip is required but nullable to satisfy OpenAI's JSON schema requirements.
 * All properties must be in the required array for OpenAI's response_format.
 */
export const PillarBreakdownSchema = z
  .object({
    status: PillarStatusSchema,
    rationale: z.string().min(1, 'Rationale is required'),
    tip: z.string().nullable(),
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
 * The bucket is a free-form category name chosen by the AI model to best describe the suggestion.
 * It may match examples from NEXT_STEP_BUCKETS or be a custom category name.
 */
export const NextStepSuggestionSchema = z
  .object({
    bucket: z.string().min(1, 'Bucket is required'),
    tip: z.string().min(1, 'Tip is required'),
  })
  .strict();

export type NextStepSuggestion = z.infer<typeof NextStepSuggestionSchema>;

/**
 * Evaluation metadata including duration and model information.
 */
export interface EvaluationMetadata {
  readonly durationMs: number;
  readonly model?: string;
  readonly provider?: string;
  readonly tokens?: {
    readonly prompt?: number;
    readonly completion?: number;
    readonly total?: number;
  };
  readonly source?: string;
}

/**
 * Result of adherence evaluation.
 */
export interface AdherenceResult {
  readonly promptAdherenceScore: number;
  readonly breakdown: AdherenceBreakdown;
  readonly metadata: EvaluationMetadata;
  readonly durationMs: number;
}

/**
 * Result of next steps evaluation.
 */
export interface NextStepsResult {
  readonly nextSteps: readonly NextStepSuggestion[];
  readonly metadata: EvaluationMetadata;
  readonly durationMs: number;
}

/**
 * Options for adherence evaluation.
 */
export interface EvaluateAdherenceOptions {
  readonly providerOverride?: string;
  readonly signal?: AbortSignal;
}

/**
 * Options for next steps evaluation.
 */
export interface EvaluateNextStepsOptions {
  readonly providerOverride?: string;
  readonly signal?: AbortSignal;
}

