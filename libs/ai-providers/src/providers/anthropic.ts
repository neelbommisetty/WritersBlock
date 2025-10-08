import Anthropic, { type ClientOptions } from '@anthropic-ai/sdk';
import type {
  ContentBlock,
  Message,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/messages/messages';
import type { BaseModel, ModelCallInput, ModelCallMode } from '@writers-block/ai-core';

import {
  CostTier,
  type ModelDefinition,
  type ModelFactory,
  type ModelFactoryOptions,
  ProviderId,
} from '../types.js';
import { modelRegistry, type ModelRegistry } from '../registry.js';
import { getAnthropicDefaults } from '../config.js';

const DEFAULT_ANTHROPIC_MODES: readonly ModelCallMode[] = ['text', 'json'];
const DEFAULT_JSON_SCHEMA_NAME = 'response';
const DEFAULT_MAX_OUTPUT_TOKENS = 1024;
const ANTHROPIC_BETA_HEADER = 'anthropic-beta';
const RESPONSE_FORMAT_BETA = 'response-format-1';

type HeaderTuple = readonly [string, string];
type HeaderObject = Record<string, string>;
type HeadersInput = HeaderObject | readonly HeaderTuple[] | Headers;
type HeadersOutput = HeaderObject | Headers;

const ensureBetaHeaderValue = (value?: string): string => {
  const tokens = typeof value === 'string' ? value.split(',') : [];
  const values = tokens
    .map((token) => token.trim())
    .filter((token): token is string => token.length > 0);

  if (!values.some((token) => token.toLowerCase() === RESPONSE_FORMAT_BETA)) {
    values.push(RESPONSE_FORMAT_BETA);
  }

  return values.join(', ');
};

const ensureResponseFormatBetaHeader = (headers?: HeadersInput): HeadersOutput => {
  if (headers instanceof Headers) {
    const existing = headers.get(ANTHROPIC_BETA_HEADER) ?? undefined;
    headers.set(ANTHROPIC_BETA_HEADER, ensureBetaHeaderValue(existing));
    return headers;
  }

  const resolvedEntries: HeaderTuple[] = Array.isArray(headers)
    ? [...headers]
    : headers
      ? Object.entries(headers)
      : [];

  let hasBetaHeader = false;
  const resolvedObject: HeaderObject = {};

  for (const [key, value] of resolvedEntries) {
    if (key.toLowerCase() === ANTHROPIC_BETA_HEADER) {
      hasBetaHeader = true;
      resolvedObject[key] = ensureBetaHeaderValue(value);
    } else {
      resolvedObject[key] = value;
    }
  }

  if (!hasBetaHeader) {
    resolvedObject[ANTHROPIC_BETA_HEADER] = RESPONSE_FORMAT_BETA;
  }

  return resolvedObject;
};

export interface AnthropicModelOverrides {
  readonly maxOutputTokens?: number;
  readonly contextWindow?: number;
  readonly costTier?: CostTier;
  readonly tags?: readonly string[];
  readonly modes?: readonly ModelCallMode[];
  readonly supportsJson?: boolean;
  readonly name?: string;
}

export interface AnthropicModelFactoryOptions extends ModelFactoryOptions {
  readonly apiKey?: string;
  readonly client?: Anthropic;
  readonly clientOptions?: ClientOptions;
}

export interface AnthropicModelDefinitionConfig extends AnthropicModelOverrides {
  readonly key: `${ProviderId.Anthropic}.${string}`;
  readonly modelId: string;
  readonly label: string;
  readonly description?: string;
  readonly releaseStage?: 'experimental' | 'beta' | 'ga';
}

interface AnthropicJsonResponseFormat {
  readonly type: 'json_schema';
  readonly json_schema: {
    readonly name: string;
    readonly schema: Record<string, unknown>;
  };
}

type AnthropicMessageRequest = MessageCreateParamsNonStreaming & {
  readonly response_format?: AnthropicJsonResponseFormat;
};

const ensureAnthropicClient = (
  options?: AnthropicModelFactoryOptions,
): Anthropic => {
  const defaults = getAnthropicDefaults();

  if (options?.client) {
    return options.client;
  }

  if (defaults?.client) {
    return defaults.client;
  }

  const clientOptions: ClientOptions = {
    ...(defaults?.clientOptions ?? {}),
    ...(options?.clientOptions ?? {}),
  };

  const apiKey =
    options?.apiKey ?? clientOptions.apiKey ?? defaults?.apiKey ?? defaults?.clientOptions?.apiKey;

  if (!apiKey) {
    throw new Error(
      'Anthropic API key is not configured. Provide credentials when creating the model or call setAnthropicDefaults() before registering models.',
    );
  }

  clientOptions.apiKey = apiKey;

  clientOptions.defaultHeaders = ensureResponseFormatBetaHeader(
    clientOptions.defaultHeaders as HeadersInput | undefined,
  );

  return new Anthropic(clientOptions);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const serialiseJson = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }

  if (value === undefined) {
    return undefined;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
};

const readContentBlockText = (block: ContentBlock | unknown): string | undefined => {
  if (!isObject(block)) {
    return undefined;
  }

  const type = typeof block.type === 'string' ? block.type : undefined;

  if (type === 'text') {
    const textValue = block.text;
    return typeof textValue === 'string' ? textValue : undefined;
  }

  if (type === 'json') {
    if ('json' in block) {
      return serialiseJson((block as { json?: unknown }).json);
    }

    if ('data' in block) {
      return serialiseJson((block as { data?: unknown }).data);
    }
  }

  if (type === 'tool_use' && 'input' in block) {
    return serialiseJson((block as { input?: unknown }).input);
  }

  if (type === 'tool_result' && 'content' in block) {
    const content = (block as { content?: unknown }).content;

    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      const textChunks = content
        .map((entry) => readContentBlockText(entry as ContentBlock | unknown))
        .filter((value): value is string => typeof value === 'string');

      if (textChunks.length > 0) {
        return textChunks.join('');
      }
    }
  }

  if ('text' in block && typeof block.text === 'string') {
    return block.text;
  }

  return undefined;
};

const extractResponseText = (message: Message): string => {
  const textChunks: string[] = [];

  for (const block of message.content ?? []) {
    const text = readContentBlockText(block);

    if (typeof text === 'string' && text.length > 0) {
      textChunks.push(text);
    }
  }

  if (textChunks.length === 0) {
    throw new Error('Anthropic response did not include text content.');
  }

  return textChunks.join('');
};

export const createAnthropicModel = (
  model: string,
  overrides: AnthropicModelOverrides = {},
  options?: AnthropicModelFactoryOptions,
): BaseModel => {
  const client = ensureAnthropicClient(options);
  const resolvedModes = (overrides.modes ?? DEFAULT_ANTHROPIC_MODES) as readonly ModelCallMode[];
  const supportsJson = overrides.supportsJson ?? resolvedModes.includes('json');
  const resolvedTags = overrides.tags ? [...overrides.tags] : undefined;
  const maxOutputTokens = overrides.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;

  return {
    name: overrides.name ?? model,
    caps: {
      modes: resolvedModes,
      supportsJson,
      maxOutputTokens,
      contextWindow: overrides.contextWindow,
      costTier: overrides.costTier,
      tags: resolvedTags,
    },
    async call(input: ModelCallInput) {
      const mode: ModelCallMode = input.mode ?? 'text';

      if (!resolvedModes.includes(mode)) {
        throw new Error(
          `Mode "${mode}" is not supported by Anthropic model "${model}". Supported modes: ${resolvedModes.join(', ')}.`,
        );
      }

      if (mode === 'json' && !supportsJson) {
        throw new Error(`Anthropic model "${model}" is not configured to support JSON responses.`);
      }

      let request: AnthropicMessageRequest = {
        model,
        messages: [
          {
            role: 'user',
            content: input.prompt,
          },
        ],
        max_tokens: maxOutputTokens,
      };

      if (mode === 'json') {
        const schema = (input.jsonSchema ?? { type: 'object' }) as Record<string, unknown>;
        const jsonRequest: AnthropicMessageRequest = {
          ...request,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: DEFAULT_JSON_SCHEMA_NAME,
              schema,
            },
          },
        };

        request = jsonRequest;
      }

      const response = await client.messages.create(
        request,
        mode === 'json' || input.signal
          ? {
              ...(input.signal ? { signal: input.signal } : {}),
              ...(mode === 'json'
                ? { headers: ensureResponseFormatBetaHeader(undefined) }
                : {}),
            }
          : undefined,
      );

      const text = extractResponseText(response);

      return { text };
    },
  };
};

const createAnthropicModelDefinition = (
  config: AnthropicModelDefinitionConfig,
): ModelDefinition => {
  const resolvedModes = (config.modes ?? DEFAULT_ANTHROPIC_MODES) as readonly ModelCallMode[];
  const supportsJson = config.supportsJson ?? resolvedModes.includes('json');
  const resolvedTags = config.tags ? [...config.tags] : undefined;
  const maxOutputTokens = config.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;

  return {
    metadata: {
      key: config.key,
      providerId: ProviderId.Anthropic,
      label: config.label,
      description: config.description,
      modelId: config.modelId,
      releaseStage: config.releaseStage,
      modes: resolvedModes,
      supportsJson,
      maxOutputTokens,
      contextWindow: config.contextWindow,
      costTier: config.costTier,
      tags: resolvedTags,
    },
    create: ((options?: AnthropicModelFactoryOptions) =>
      createAnthropicModel(
        config.modelId,
        {
          maxOutputTokens,
          contextWindow: config.contextWindow,
          costTier: config.costTier,
          tags: resolvedTags,
          modes: resolvedModes,
          supportsJson,
          name: config.label,
        },
        options,
      )) as ModelFactory,
  };
};

const DEFAULT_ANTHROPIC_MODEL_CONFIGS: readonly AnthropicModelDefinitionConfig[] = [
  {
    key: 'anthropic.claude-3.5-sonnet-latest',
    modelId: 'claude-3-5-sonnet-latest',
    label: 'Anthropic Claude 3.5 Sonnet',
    description: 'Balanced Claude 3.5 Sonnet model optimised for high-quality reasoning and structured outputs.',
    releaseStage: 'ga',
    maxOutputTokens: 8192,
    contextWindow: 200000,
    costTier: CostTier.Premium,
    tags: ['claude', 'sonnet', 'responses'],
  },
];

export const anthropicDefaultModelDefinitions: readonly ModelDefinition[] =
  DEFAULT_ANTHROPIC_MODEL_CONFIGS.map(createAnthropicModelDefinition);

export const registerDefaultAnthropicModels = (
  registry: ModelRegistry = modelRegistry,
): void => {
  for (const definition of anthropicDefaultModelDefinitions) {
    if (registry.has(definition.metadata.key)) {
      continue;
    }

    registry.register(definition);
  }
};

registerDefaultAnthropicModels();
