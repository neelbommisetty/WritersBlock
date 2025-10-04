import type Anthropic from '@anthropic-ai/sdk';
import type { BaseModel } from 'ai-core';

import type { ProviderFactory, ProviderFactoryOptions, RegisteredProvider } from '../types.js';

export interface AnthropicProviderOptions extends ProviderFactoryOptions {
  apiKey?: string;
  client?: Anthropic;
  clientOptions?: Record<string, unknown>;
}

export const createAnthropicModel = (_options?: AnthropicProviderOptions): BaseModel => {
  throw new Error('Anthropic provider is not implemented yet.');
};

export const anthropicProviderRegistration: RegisteredProvider = {
  name: 'anthropic',
  create: createAnthropicModel as ProviderFactory,
  meta: {
    sdk: '@anthropic-ai/sdk',
  },
};
