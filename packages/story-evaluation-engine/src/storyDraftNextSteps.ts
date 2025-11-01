import { callJson, type CallJsonParams } from '@writers-block/ai-core';
import { getModelFor, type ModelKey } from '@writers-block/ai-providers';
import { createLogger } from '@writers-block/logger';
import { z } from 'zod';

import { buildNextStepsPrompt } from './evaluation/buildNextStepsPrompt.js';
import { MIN_DRAFT_LENGTH, NEXT_STEP_BUCKETS } from './evaluation/constants.js';
import {
  type AdherenceResult,
  type DraftContent,
  type EvaluateNextStepsOptions,
  type EvaluationContext,
  type EvaluationMetadata,
  type NextStepSuggestion,
  NextStepSuggestionSchema,
  type NextStepsResult,
} from './evaluation/types.js';
import { evaluateNextStepsQuality } from './quality/evaluators.js';

const logger = createLogger('story-evaluation-engine:storyDraftNextSteps');

const NextStepsOutputSchema = z
  .object({
    suggestions: z.array(NextStepSuggestionSchema).min(1, 'At least one suggestion is required'),
  })
  .strict();

export interface StoryDraftNextStepsInput {
  readonly draftContent: DraftContent;
  readonly context?: EvaluationContext;
  readonly adherenceResult?: AdherenceResult;
}

/**
 * Generates next-step suggestions for a draft using AI.
 *
 * @param input - Draft content with optional context and adherence results
 * @param options - Optional provider override and abort signal
 * @returns Next-step suggestions with tips and metadata
 * @throws Error if draft is too short or evaluation fails
 */
export const storyDraftNextSteps = async (
  input: StoryDraftNextStepsInput,
  options: EvaluateNextStepsOptions = {},
): Promise<NextStepsResult> => {
  const { draftContent, context, adherenceResult } = input;
  const start = Date.now();

  // Validate minimum draft length
  if (draftContent.plainText.trim().length < MIN_DRAFT_LENGTH) {
    const errorMessage = `Draft content must be at least ${MIN_DRAFT_LENGTH} characters. Current length: ${draftContent.plainText.trim().length}`;
    logger.warn('Draft too short for next steps evaluation', {
      length: draftContent.plainText.trim().length,
      minLength: MIN_DRAFT_LENGTH,
    });
    throw new Error(errorMessage);
  }

  logger.debug('Evaluating next steps', {
    draftLength: draftContent.plainText.length,
    hasContext: context !== undefined,
    hasAdherenceResult: adherenceResult !== undefined,
    providerOverride: options.providerOverride ?? null,
  });

  const instruction = buildNextStepsPrompt(draftContent, context, adherenceResult);

  // Use 'storyDraftNextSteps' route which is pre-configured with rotating failover
  // Can be overridden via options.providerOverride
  const model = getModelFor('storyDraftNextSteps', options.providerOverride as ModelKey | undefined);
  logger.info('Resolved next steps model', {
    modelName: model.name,
    providerOverride: options.providerOverride ?? null,
  });

  const callParams: CallJsonParams<typeof NextStepsOutputSchema> = {
    prompt: instruction,
    schema: NextStepsOutputSchema,
    ...(options.signal ? { signal: options.signal } : {}),
  };

  try {
    const result = await callJson(model, callParams);
    const suggestions = result.suggestions;

    // Validate bucket values against predefined categories
    const validatedSuggestions: NextStepSuggestion[] = suggestions.map((suggestion) => {
      if (!NEXT_STEP_BUCKETS.includes(suggestion.bucket as (typeof NEXT_STEP_BUCKETS)[number])) {
        logger.warn('Invalid bucket in suggestion, using first valid bucket', {
          invalidBucket: suggestion.bucket,
          validBuckets: NEXT_STEP_BUCKETS,
        });
        return {
          ...suggestion,
          bucket: NEXT_STEP_BUCKETS[0],
        };
      }
      return suggestion;
    });

    const durationMs = Date.now() - start;

    const metadata: EvaluationMetadata = {
      durationMs,
      model: model.name,
      source: 'story-evaluation-engine',
    };

    logger.info('Next steps evaluation succeeded', {
      modelName: model.name,
      suggestionCount: validatedSuggestions.length,
      durationMs,
    });

    // Optional quality evaluation (enabled via EVAL_QUALITY_LOGGING env var)
    if (process.env.EVAL_QUALITY_LOGGING === 'true') {
      try {
        const qualityScore = evaluateNextStepsQuality(
          {
            nextSteps: validatedSuggestions,
            metadata,
            durationMs,
          },
          draftContent.plainText.length,
        );
        logger.debug('Next steps quality evaluation', {
          overallQuality: qualityScore.overall,
          subScores: qualityScore.scores,
          feedback: qualityScore.feedback,
          modelName: model.name,
        });
      } catch (qualityError) {
        // Don't fail the main evaluation if quality check fails
        logger.warn('Quality evaluation failed', {
          error: qualityError instanceof Error ? qualityError.message : String(qualityError),
        });
      }
    }

    return {
      nextSteps: validatedSuggestions,
      metadata,
      durationMs,
    };
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('Next steps evaluation failed', {
      modelName: model.name,
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

