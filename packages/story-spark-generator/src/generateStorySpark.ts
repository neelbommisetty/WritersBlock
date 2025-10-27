import { callJson, type CallJsonParams } from '@writers-block/ai-core';
import { getModelFor, type ModelKey } from '@writers-block/ai-providers';
import { createLogger } from '@writers-block/logger';

import { buildStorySparkInstruction } from './story-spark/buildStorySparkInstruction.js';
import {
  StorySparkGenInput,
  StorySparkGenOutput,
  type StorySparkGenInputType,
} from './story-spark/storySparkSchemas.js';

export interface GenerateStorySparkOptions {
  readonly providerOverride?: ModelKey;
  readonly signal?: AbortSignal;
}

export type GenerateStorySparkResult = Pick<StorySparkGenInputType, never> & {
  readonly title: string;
  readonly spark: string;
  readonly hint: string;
};

const logger = createLogger('story-spark-generator:generateStorySpark');

export const generateStorySpark = async (
  input: unknown,
  options: GenerateStorySparkOptions = {},
): Promise<GenerateStorySparkResult> => {
  const payload = StorySparkGenInput.parse(input);
  const start = Date.now();

  const genreKey = payload.genre.id;
  const plotPointKey = payload.plotPoint.id;
  const worldSettingKey = payload.setting.id;

  logger.debug('Generating story spark with resolved payload', {
    genre: genreKey,
    plotPoint: plotPointKey,
    worldSetting: worldSettingKey,
    providerOverride: options.providerOverride ?? null,
  });
  const instruction = buildStorySparkInstruction(payload);

  const model = getModelFor('storySparkGen', options.providerOverride);
  logger.info('Resolved story spark generation model', {
    modelName: model.name,
    providerOverride: options.providerOverride ?? null,
  });

  const callParams: CallJsonParams<typeof StorySparkGenOutput> = {
    prompt: instruction,
    schema: StorySparkGenOutput,
    ...(options.signal ? { signal: options.signal } : {}),
  };

  try {
    const response = await callJson(model, callParams);

    logger.info('Story spark generation succeeded', {
      modelName: model.name,
      genre: genreKey,
      plotPoint: plotPointKey,
      worldSetting: worldSettingKey,
      durationMs: Date.now() - start,
      includeHint: payload.includeHint ?? true,
    });

    return {
      title: response.title,
      spark: response.spark,
      hint: response.hint,
    };
  } catch (error) {
    logger.error('Story spark generation failed', {
      modelName: model.name,
      genre: genreKey,
      plotPoint: plotPointKey,
      worldSetting: worldSettingKey,
      durationMs: Date.now() - start,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};
