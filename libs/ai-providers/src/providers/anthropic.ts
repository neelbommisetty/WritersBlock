import type Anthropic from '@anthropic-ai/sdk';
import type { BaseModel } from 'ai-core';

import {
  CostTier,
  type ModelDefinition,
  type ModelFactory,
  type ModelFactoryOptions,
  ProviderId,
} from '../types.js';

export interface AnthropicModelFactoryOptions extends ModelFactoryOptions {
  apiKey?: string;
  client?: Anthropic;
  clientOptions?: Record<string, unknown>;
}

export const createAnthropicModel = (_options?: AnthropicModelFactoryOptions): BaseModel => {
  throw new Error('Anthropic provider is not implemented yet.');
};

export const anthropicPlaceholderModel: ModelDefinition = {
  create: createAnthropicModel as ModelFactory,
  metadata: {
    key: 'anthropic.placeholder',
    providerId: ProviderId.Anthropic,
    label: 'Anthropic Placeholder',
    description: 'Placeholder definition until concrete Anthropic models are implemented.',
    modelId: 'placeholder',
    modes: ['text'] as const,
    supportsJson: false,
    costTier: CostTier.Standard,
    tags: ['placeholder'] as const,
  },
};
