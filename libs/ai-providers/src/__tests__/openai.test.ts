import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('openai', () => ({
  __esModule: true,
  default: vi.fn(),
}));

import type OpenAI from 'openai';
import { createOpenAIModel } from '../providers/openai.js';

const originalEnv = process.env.OPENAI_API_KEY;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  if (originalEnv === undefined) {
    delete process.env.OPENAI_API_KEY;
  } else {
    process.env.OPENAI_API_KEY = originalEnv;
  }
});

describe('createOpenAIModel', () => {
  it('throws when no API key is configured', () => {
    delete process.env.OPENAI_API_KEY;

    expect(() => createOpenAIModel('gpt-test')).toThrow(
      'OpenAI API key is not configured. Set the OPENAI_API_KEY environment variable to continue.',
    );
  });

  it('sends JSON schema requests in JSON mode and returns parsed text', async () => {
    const responsesCreate = vi
      .fn()
      .mockResolvedValue({
        output_text: '',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: '{"message":"ok"}',
              },
            ],
          },
        ],
      });
    const client = {
      responses: {
        create: responsesCreate,
      },
    } as unknown as OpenAI;
    const schema = {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
      required: ['message'],
    } as const;
    const model = createOpenAIModel('gpt-json', {}, { client });

    const result = await model.call({
      prompt: 'Return JSON',
      mode: 'json',
      jsonSchema: schema,
    });

    expect(responsesCreate).toHaveBeenCalledTimes(1);
    expect(responsesCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-json',
        input: 'Return JSON',
        text: {
          format: {
            type: 'json_schema',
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
