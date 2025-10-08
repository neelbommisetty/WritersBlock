import Anthropic, { type ClientOptions as AnthropicClientOptions } from '@anthropic-ai/sdk';
import OpenAI, { type ClientOptions as OpenAIClientOptions } from 'openai';

export type OpenAIDefaults = Readonly<{
  apiKey?: string;
  client?: OpenAI;
  clientOptions?: OpenAIClientOptions;
}>;

export type AnthropicDefaults = Readonly<{
  apiKey?: string;
  client?: Anthropic;
  clientOptions?: AnthropicClientOptions;
}>;

let openAIDefaults: OpenAIDefaults | undefined;
let anthropicDefaults: AnthropicDefaults | undefined;

const cloneOpenAIDefaults = (
  defaults: OpenAIDefaults | undefined,
): OpenAIDefaults | undefined => {
  if (!defaults) {
    return undefined;
  }

  const clientOptions = defaults.clientOptions
    ? { ...defaults.clientOptions }
    : undefined;

  return {
    ...defaults,
    clientOptions,
  };
};

const cloneAnthropicDefaults = (
  defaults: AnthropicDefaults | undefined,
): AnthropicDefaults | undefined => {
  if (!defaults) {
    return undefined;
  }

  const clientOptions = defaults.clientOptions
    ? { ...defaults.clientOptions }
    : undefined;

  return {
    ...defaults,
    clientOptions,
  };
};

export const setOpenAIDefaults = (defaults: OpenAIDefaults | undefined): void => {
  openAIDefaults = cloneOpenAIDefaults(defaults);
};

export const getOpenAIDefaults = (): OpenAIDefaults | undefined =>
  cloneOpenAIDefaults(openAIDefaults);

export const setAnthropicDefaults = (defaults: AnthropicDefaults | undefined): void => {
  anthropicDefaults = cloneAnthropicDefaults(defaults);
};

export const getAnthropicDefaults = (): AnthropicDefaults | undefined =>
  cloneAnthropicDefaults(anthropicDefaults);

export const resetProviderDefaults = (): void => {
  openAIDefaults = undefined;
  anthropicDefaults = undefined;
};
