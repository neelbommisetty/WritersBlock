import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCallJson = vi.fn();
const mockGetModelFor = vi.fn();

vi.mock(
  '@writers-block/ai-core',
  () => ({
    callJson: (...args: unknown[]) => mockCallJson(...args),
  }),
  { virtual: true },
);

vi.mock(
  '@writers-block/ai-providers',
  () => ({
    getModelFor: (...args: unknown[]) => mockGetModelFor(...args),
  }),
  { virtual: true },
);

describe('generatePrompt', () => {
  beforeEach(() => {
    mockCallJson.mockReset();
    mockGetModelFor.mockReset();
    mockGetModelFor.mockReturnValue({
      name: 'test-model',
      caps: { modes: ['json'] },
      call: vi.fn(),
    });
  });

  const validInput = {
    genre: {
      genre: 'Science Fiction',
      description: 'Futuristic explorations and advanced tech.',
      voiceHints: ['curious'],
      motifs: ['discovery'],
    },
    plotPoint: {
      id: 'pp-001',
      plotPoint: 'Unexpected Discovery',
      premise: 'A signal arrives from deep space.',
      conflict: 'The crew disagrees on how to respond.',
      novelty: 'novel' as const,
    },
    setting: {
      name: 'Orbital Station',
      description: 'A bustling research hub orbiting a new world.',
      worldTime: 'Far Future',
      scale: 'Station',
      worldType: 'Science Fiction',
    },
  } as const;

  it('returns prompt data from the AI call', async () => {
    mockCallJson.mockResolvedValue({
      title: 'Beacon of Glass',
      prompt: 'Write about a crew deciphering an alien signal.',
      hint: 'Lean into curiosity and unease.',
    });

    const { generatePrompt } = await import('./generatePrompt');
    const result = await generatePrompt(validInput, {
      providerOverride: 'anthropic.test',
      temperature: 1.1,
    });

    expect(mockGetModelFor).toHaveBeenCalledWith('promptGen', 'anthropic.test');
    expect(mockCallJson).toHaveBeenCalledTimes(1);
    expect(mockCallJson.mock.calls[0]?.[1]).toMatchObject({
      temperature: 1.1,
      schema: expect.any(Object),
    });
    expect(result).toEqual({
      title: 'Beacon of Glass',
      prompt: 'Write about a crew deciphering an alien signal.',
      hint: 'Lean into curiosity and unease.',
    });
  });

  it('falls back to input temperature and passes signal', async () => {
    const abort = new AbortController();
    mockCallJson.mockResolvedValue({
      title: 'Fallback Title',
      prompt: 'Prompt body',
      hint: 'Hint body',
    });

    const { generatePrompt } = await import('./generatePrompt');
    await generatePrompt({ ...validInput, temperature: 0.6 }, { signal: abort.signal });

    const callArgs = mockCallJson.mock.calls[0]?.[1];
    expect(callArgs).toMatchObject({ temperature: 0.6, signal: abort.signal });
  });

  it('rejects invalid payloads', async () => {
    const { generatePrompt } = await import('./generatePrompt');

    await expect(generatePrompt({})).rejects.toThrow();
    expect(mockCallJson).not.toHaveBeenCalled();
  });
});
