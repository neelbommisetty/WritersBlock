import type { OpenAIProvider } from '@ai-sdk/openai';
import { describe, expect, it, vi } from 'vitest';

import {
  createAgentModelProviderRegistry,
  DEFAULT_AGENT_MODEL,
  ModelProviderConfigurationError,
  MVP_AGENT_RUNTIME_POLICY,
} from '../../../src/main/agent-runtime/model-provider-registry.js';

function fakeOpenAIProvider(): {
  readonly provider: OpenAIProvider;
  readonly responses: ReturnType<typeof vi.fn>;
} {
  const responses = vi.fn((modelId: string) => ({
    specificationVersion: 'v3',
    provider: 'openai.responses',
    modelId,
    supportedUrls: {},
    doGenerate: vi.fn(),
    doStream: vi.fn(),
  }));
  return {
    responses,
    provider: {
      responses,
      embeddingModel: vi.fn(),
      imageModel: vi.fn(),
    } as unknown as OpenAIProvider,
  };
}

describe('main-only model provider registry', () => {
  it('stays lazy and resolves the direct OpenAI Responses model once', () => {
    const fake = fakeOpenAIProvider();
    const createOpenAIProvider = vi.fn(() => fake.provider);
    const readOpenAIApiKey = vi.fn(() => '  test-key  ');
    const registry = createAgentModelProviderRegistry({
      createOpenAIProvider,
      readOpenAIApiKey,
    });

    expect(createOpenAIProvider).not.toHaveBeenCalled();
    const first = registry.resolve();
    const second = registry.resolve();

    expect(first).toBe(second);
    expect(first.reference).toEqual(DEFAULT_AGENT_MODEL);
    expect(fake.responses).toHaveBeenCalledWith('gpt-5.4-mini');
    expect(createOpenAIProvider).toHaveBeenCalledOnce();
    expect(createOpenAIProvider).toHaveBeenCalledWith({ apiKey: 'test-key' });
    expect(readOpenAIApiKey).toHaveBeenCalledOnce();
  });

  it('keeps OpenAI storage, parallel calls, and AI SDK telemetry disabled', () => {
    const resolved = createAgentModelProviderRegistry({
      createOpenAIProvider: () => fakeOpenAIProvider().provider,
      readOpenAIApiKey: () => 'test-key',
    }).resolve();

    expect(resolved.providerOptions).toEqual({
      openai: { parallelToolCalls: false, store: false },
    });
    expect(MVP_AGENT_RUNTIME_POLICY).toEqual({
      maxRetries: 1,
      maxOutputTokens: 4_000,
      timeout: { totalMs: 90_000, stepMs: 45_000 },
      stepLimit: 8,
      telemetry: {
        isEnabled: false,
        recordInputs: false,
        recordOutputs: false,
      },
    });
  });

  it('does not require credentials until model resolution', () => {
    const registry = createAgentModelProviderRegistry({
      createOpenAIProvider: () => fakeOpenAIProvider().provider,
      readOpenAIApiKey: () => '   ',
    });

    expect(() => registry.resolve()).toThrow(
      new ModelProviderConfigurationError('openai-api-key-missing'),
    );
  });

  it('rejects models that have not been reviewed and registered', () => {
    const readOpenAIApiKey = vi.fn(() => 'test-key');
    const registry = createAgentModelProviderRegistry({
      createOpenAIProvider: () => fakeOpenAIProvider().provider,
      readOpenAIApiKey,
    });

    expect(() => registry.resolve({ provider: 'openai', model: 'gpt-5.6-sol' })).toThrow(
      new ModelProviderConfigurationError('model-not-supported'),
    );
    expect(readOpenAIApiKey).not.toHaveBeenCalled();
  });
});
