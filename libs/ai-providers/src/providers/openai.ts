import type OpenAI from 'openai';
import type { BaseModel } from 'ai-core';

import {
  CostTier,
  type ModelDefinition,
  type ModelFactory,
  type ModelFactoryOptions,
  ProviderId,
} from '../types.js';

export interface OpenAIModelFactoryOptions extends ModelFactoryOptions {
  apiKey?: string;
  client?: OpenAI;
  clientOptions?: Record<string, unknown>;
}

export const createOpenAIModel = (_options?: OpenAIModelFactoryOptions): BaseModel => {
  throw new Error('OpenAI provider is not implemented yet.');
};

export const openAIPlaceholderModel: ModelDefinition = {
  create: createOpenAIModel as ModelFactory,
  metadata: {
    key: 'openai.placeholder',
    providerId: ProviderId.OpenAI,
    label: 'OpenAI Placeholder',
    description: 'Placeholder definition until concrete OpenAI models are implemented.',
    modelId: 'placeholder',
    modes: ['text'] as const,
    supportsJson: false,
    costTier: CostTier.Standard,
    tags: ['placeholder'] as const,
  },
};
