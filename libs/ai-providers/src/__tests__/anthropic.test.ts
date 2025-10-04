import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: vi.fn(),
}));

import type Anthropic from '@anthropic-ai/sdk';
import { createAnthropicModel } from '../providers/anthropic.js';

const originalEnv = process.env.ANTHROPIC_API_KEY;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  if (originalEnv === undefined) {
    delete process.env.ANTHROPIC_API_KEY;
  } else {
    process.env.ANTHROPIC_API_KEY = originalEnv;
  }
});

describe('createAnthropicModel', () => {
  it('throws when no API key is configured', () => {
    delete process.env.ANTHROPIC_API_KEY;

    expect(() => createAnthropicModel('claude-test')).toThrow(
      'Anthropic API key is not configured. Set the ANTHROPIC_API_KEY environment variable to continue.',
    );
  });

  it('sends JSON schema requests in JSON mode and returns parsed text', async () => {
    const messagesCreate = vi
      .fn()
      .mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '{"message":"ok"}',
          },
        ],
      });
    const client = {
      messages: {
        create: messagesCreate,
      },
    } as unknown as Anthropic;
    const schema = {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
      required: ['message'],
    } as const;
    const model = createAnthropicModel('claude-json', {}, { client });

    const result = await model.call({
      prompt: 'Return JSON',
      mode: 'json',
      jsonSchema: schema,
    });

    expect(messagesCreate).toHaveBeenCalledTimes(1);
    expect(messagesCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-json',
        messages: [
          {
            role: 'user',
            content: 'Return JSON',
          },
        ],
        max_tokens: 1024,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'response',
            schema,
          },
        },
      }),
      undefined,
    );
    expect(result.text).toBe('{"message":"ok"}');
  });
});
