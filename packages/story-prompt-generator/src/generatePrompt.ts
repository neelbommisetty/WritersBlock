import { callJson, type CallJsonParams } from '@writers-block/ai-core';
import { getModelFor, type ModelKey } from '@writers-block/ai-providers';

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

export const generatePrompt = async (
  input: unknown,
  options: GeneratePromptOptions = {},
): Promise<GeneratePromptResult> => {
  const payload = PromptGenInput.parse(input);
  const instruction = buildPromptInstruction(payload);

  const model = getModelFor('promptGen', options.providerOverride);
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

  const response = await callJson(model, callParams);

  return {
    title: response.title,
    prompt: response.prompt,
    hint: response.hint,
  };
};
