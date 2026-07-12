import { createOpenAI, type OpenAIProvider } from '@ai-sdk/openai';
import type { ModelRef } from '@writers-block/writing-project-domain';
import {
  createProviderRegistry,
  customProvider,
  type LanguageModel,
  type ToolLoopAgentSettings,
} from 'ai';

type AgentProviderOptions = NonNullable<ToolLoopAgentSettings['providerOptions']>;

export const DEFAULT_AGENT_MODEL = Object.freeze({
  provider: 'openai',
  model: 'gpt-5.4-mini',
});

export const MVP_AGENT_RUNTIME_POLICY = Object.freeze({
  maxRetries: 1,
  maxOutputTokens: 4_000,
  timeout: Object.freeze({
    totalMs: 90_000,
    stepMs: 45_000,
  }),
  stepLimit: 8,
  telemetry: Object.freeze({
    isEnabled: false,
    recordInputs: false,
    recordOutputs: false,
  }),
});

const OPENAI_PROVIDER_OPTIONS = Object.freeze({
  openai: Object.freeze({
    parallelToolCalls: false,
    store: false,
  }),
}) satisfies AgentProviderOptions;

export type AgentModelReference = ModelRef;

export interface ResolvedAgentModel {
  readonly reference: AgentModelReference;
  readonly languageModel: LanguageModel;
  readonly providerOptions: AgentProviderOptions;
}

export type ModelProviderConfigurationErrorCode = 'model-not-supported' | 'openai-api-key-missing';

export class ModelProviderConfigurationError extends Error {
  readonly retryable = false;

  constructor(readonly code: ModelProviderConfigurationErrorCode) {
    super(code);
    this.name = 'ModelProviderConfigurationError';
  }
}

interface ModelProviderRegistryDependencies {
  readonly createOpenAIProvider: (options: { readonly apiKey: string }) => OpenAIProvider;
  readonly readOpenAIApiKey: () => string | undefined;
}

export interface AgentModelProviderRegistry {
  resolve(reference?: AgentModelReference): ResolvedAgentModel;
}

const defaultDependencies: ModelProviderRegistryDependencies = {
  createOpenAIProvider: (options) => createOpenAI(options),
  readOpenAIApiKey: () => process.env.OPENAI_API_KEY,
};

function readRequiredApiKey(read: () => string | undefined): string {
  const value = read()?.trim();
  if (value === undefined || value.length === 0) {
    throw new ModelProviderConfigurationError('openai-api-key-missing');
  }
  return value;
}

export function createAgentModelProviderRegistry(
  overrides: Partial<ModelProviderRegistryDependencies> = {},
): AgentModelProviderRegistry {
  const dependencies = { ...defaultDependencies, ...overrides };
  let resolvedDefault: ResolvedAgentModel | undefined;

  return {
    resolve(reference = DEFAULT_AGENT_MODEL): ResolvedAgentModel {
      if (
        reference.provider !== DEFAULT_AGENT_MODEL.provider ||
        reference.model !== DEFAULT_AGENT_MODEL.model
      ) {
        throw new ModelProviderConfigurationError('model-not-supported');
      }
      if (resolvedDefault !== undefined) return resolvedDefault;

      const openai = dependencies.createOpenAIProvider({
        apiKey: readRequiredApiKey(dependencies.readOpenAIApiKey),
      });
      const providers = createProviderRegistry({
        openai: customProvider({
          languageModels: {
            [DEFAULT_AGENT_MODEL.model]: openai.responses(DEFAULT_AGENT_MODEL.model),
          },
        }),
      });
      resolvedDefault = Object.freeze({
        reference: DEFAULT_AGENT_MODEL,
        languageModel: providers.languageModel(
          `${DEFAULT_AGENT_MODEL.provider}:${DEFAULT_AGENT_MODEL.model}`,
        ),
        providerOptions: OPENAI_PROVIDER_OPTIONS,
      });
      return resolvedDefault;
    },
  };
}
