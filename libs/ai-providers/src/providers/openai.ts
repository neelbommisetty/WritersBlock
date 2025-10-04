import type OpenAI from 'openai';
import type { BaseModel } from 'ai-core';

import type { ProviderFactory, ProviderFactoryOptions, RegisteredProvider } from '../types.js';

export interface OpenAIProviderOptions extends ProviderFactoryOptions {
  apiKey?: string;
  client?: OpenAI;
  clientOptions?: Record<string, unknown>;
}

export const createOpenAIModel = (_options?: OpenAIProviderOptions): BaseModel => {
  throw new Error('OpenAI provider is not implemented yet.');
};

export const openAIProviderRegistration: RegisteredProvider = {
  name: 'openai',
  create: createOpenAIModel as ProviderFactory,
  meta: {
    sdk: 'openai',
  },
};
