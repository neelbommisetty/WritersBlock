import { callJson, type CallJsonParams } from '@writers-block/ai-core';
import { getModelFor, type ModelKey } from '@writers-block/ai-providers';
import { createLogger } from '@writers-block/logger';

import { buildPromptInstruction } from './prompt-generator/buildPromptInstruction.js';
import { PromptGenInput, PromptGenOutput, type PromptGenInputType } from './prompt-generator/schemas.js';

export interface GeneratePromptOptions {
  readonly providerOverride?: ModelKey;
  readonly temperature?: number;
  readonly signal?: AbortSignal;
}

export type GeneratePromptResult = Pick<PromptGenInputType, never> & {
  readonly title: string;
  readonly prompt: string;
  readonly hint: string;
};

const logger = createLogger('story-prompt-generator:generatePrompt');

export const generatePrompt = async (
  input: unknown,
  options: GeneratePromptOptions = {},
): Promise<GeneratePromptResult> => {
  const payload = PromptGenInput.parse(input);
  const start = Date.now();

  const genreKey = payload.genre.id ?? payload.genre.genre;
  const subgenreLabel = payload.genre.subgenre ?? payload.genre.genre;
  const plotPointKey = payload.plotPoint.id;
  const worldSettingKey =
    payload.setting.id ?? payload.setting.name ?? payload.setting.setting ?? 'unknown-setting';

  logger.debug('Generating prompt with resolved payload', {
    genre: genreKey,
    subgenre: subgenreLabel,
    plotPoint: plotPointKey,
    worldSetting: worldSettingKey,
    providerOverride: options.providerOverride ?? null,
  });
  const instruction = buildPromptInstruction(payload);

  const model = getModelFor('promptGen', options.providerOverride);
  logger.info('Resolved prompt generation model', {
    modelName: model.name,
    providerOverride: options.providerOverride ?? null,
  });
  const temperature =
    typeof options.temperature === 'number'
      ? options.temperature
      : typeof payload.temperature === 'number'
        ? payload.temperature
        : undefined;

  const callParams: CallJsonParams<typeof PromptGenOutput> & { temperature?: number } = {
    prompt: instruction,
    schema: PromptGenOutput,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(typeof temperature === 'number' ? { temperature } : {}),
  };

  try {
    const response = await callJson(model, callParams);

    logger.info('Prompt generation succeeded', {
      modelName: model.name,
      genre: genreKey,
      subgenre: subgenreLabel,
      plotPoint: plotPointKey,
      worldSetting: worldSettingKey,
      durationMs: Date.now() - start,
      includeHint: payload.includeHint ?? false,
    });

    return {
      title: response.title,
      prompt: response.prompt,
      hint: response.hint,
    };
  } catch (error) {
    logger.error('Prompt generation failed', {
      modelName: model.name,
      genre: genreKey,
      subgenre: subgenreLabel,
      plotPoint: plotPointKey,
      worldSetting: worldSettingKey,
      durationMs: Date.now() - start,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};
