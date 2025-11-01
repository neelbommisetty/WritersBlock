import { callJson, type CallJsonParams } from '@writers-block/ai-core';
import { getModelFor, type ModelKey } from '@writers-block/ai-providers';
import { createLogger } from '@writers-block/logger';

import { buildAdherencePrompt } from './evaluation/buildAdherencePrompt.js';
import { calculateAdherenceScore } from './evaluation/calculateAdherenceScore.js';
import { MIN_DRAFT_LENGTH } from './evaluation/constants.js';
import {
  type AdherenceBreakdown,
  type AdherenceResult,
  AdherenceBreakdownSchema,
  type DraftContent,
  type EvaluateAdherenceOptions,
  type EvaluationContext,
  type EvaluationMetadata,
} from './evaluation/types.js';
import { evaluateAdherenceQuality } from './quality/evaluators.js';

const logger = createLogger('story-evaluation-engine:storyDraftAdherence');

export interface StoryDraftAdherenceInput {
  readonly context: EvaluationContext;
  readonly draftContent: DraftContent;
}

/**
 * Evaluates a draft's adherence to story spark context using AI.
 *
 * @param input - Evaluation context and draft content
 * @param options - Optional provider override and abort signal
 * @returns Adherence evaluation result with score, breakdown, and metadata
 * @throws Error if draft is too short or evaluation fails
 */
export const storyDraftAdherence = async (
  input: StoryDraftAdherenceInput,
  options: EvaluateAdherenceOptions = {},
): Promise<AdherenceResult> => {
  const { context, draftContent } = input;
  const start = Date.now();

  // Validate minimum draft length
  if (draftContent.plainText.trim().length < MIN_DRAFT_LENGTH) {
    const errorMessage = `Draft content must be at least ${MIN_DRAFT_LENGTH} characters. Current length: ${draftContent.plainText.trim().length}`;
    logger.warn('Draft too short for evaluation', {
      length: draftContent.plainText.trim().length,
      minLength: MIN_DRAFT_LENGTH,
    });
    throw new Error(errorMessage);
  }

  logger.debug('Evaluating adherence', {
    genre: context.genre.id,
    plotPoint: context.plotPoint.id,
    worldSetting: context.worldSetting.id,
    draftLength: draftContent.plainText.length,
    providerOverride: options.providerOverride ?? null,
  });

  const instruction = buildAdherencePrompt(context, draftContent);

  // Use 'storyDraftAdherence' route which is pre-configured with rotating failover
  // Can be overridden via options.providerOverride
  const model = getModelFor('storyDraftAdherence', options.providerOverride as ModelKey | undefined);
  logger.info('Resolved evaluation model', {
    modelName: model.name,
    providerOverride: options.providerOverride ?? null,
  });

  const callParams: CallJsonParams<typeof AdherenceBreakdownSchema> = {
    prompt: instruction,
    schema: AdherenceBreakdownSchema,
    ...(options.signal ? { signal: options.signal } : {}),
  };

  try {
    const breakdown = await callJson(model, callParams);
    const score = calculateAdherenceScore(breakdown);
    const durationMs = Date.now() - start;

    const metadata: EvaluationMetadata = {
      durationMs,
      model: model.name,
      source: 'story-evaluation-engine',
    };

    logger.info('Adherence evaluation succeeded', {
      modelName: model.name,
      score,
      genre: context.genre.id,
      plotPoint: context.plotPoint.id,
      worldSetting: context.worldSetting.id,
      durationMs,
    });

    // Optional quality evaluation (enabled via EVAL_QUALITY_LOGGING env var)
    if (process.env.EVAL_QUALITY_LOGGING === 'true') {
      try {
        const qualityScore = evaluateAdherenceQuality(
          {
            promptAdherenceScore: score,
            breakdown,
            metadata,
            durationMs,
          },
          context,
        );
        logger.debug('Adherence quality evaluation', {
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
      promptAdherenceScore: score,
      breakdown,
      metadata,
      durationMs,
    };
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('Adherence evaluation failed', {
      modelName: model.name,
      genre: context.genre.id,
      plotPoint: context.plotPoint.id,
      worldSetting: context.worldSetting.id,
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

