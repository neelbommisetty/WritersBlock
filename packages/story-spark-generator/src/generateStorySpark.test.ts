import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCallJson = vi.fn();
const mockGetModelFor = vi.fn();

vi.mock('@writers-block/ai-core', () => ({
  callJson: (...args: unknown[]) => mockCallJson(...args),
}));

vi.mock('@writers-block/ai-providers', () => ({
  getModelFor: (...args: unknown[]) => mockGetModelFor(...args),
}));

describe('generateStorySpark', () => {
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
      id: 'science_fiction.space_opera',
      name: 'Science Fiction',
      description: 'Futuristic explorations and advanced tech.',
    },
    plotPoint: {
      id: 'pp-001',
      plotPoint: 'Unexpected Discovery',
      premise: 'A signal arrives from deep space.',
      conflict: 'The crew disagrees on how to respond.',
      novelty: 'novel' as const,
    },
    setting: {
      id: 'orbital_station',
      name: 'Orbital Station',
      description: 'A bustling research hub orbiting a new world.',
      worldTime: 'Far Future',
      scale: 'Station',
      worldType: 'Science Fiction',
      novelty: 'novel' as const,
    },
  } as const;

  it('returns story spark data from the AI call', async () => {
    mockCallJson.mockResolvedValue({
      title: 'Beacon of Glass',
      spark: 'Write about a crew deciphering an alien signal.',
      hint: 'Lean into curiosity and unease.',
    });

    const { generateStorySpark } = await import('./generateStorySpark');
    const result = await generateStorySpark(validInput, {
      providerOverride: 'anthropic.test',
    });

    expect(mockGetModelFor).toHaveBeenCalledWith('storySparkGen', 'anthropic.test');
    expect(mockCallJson).toHaveBeenCalledTimes(1);
    expect(mockCallJson.mock.calls[0]?.[1]).toMatchObject({
      schema: expect.any(Object),
    });
    expect(result).toEqual({
      title: 'Beacon of Glass',
      spark: 'Write about a crew deciphering an alien signal.',
      hint: 'Lean into curiosity and unease.',
    });
  });

  it('passes abort signal through to callJson', async () => {
    const abort = new AbortController();
    mockCallJson.mockResolvedValue({
      title: 'Fallback Title',
      spark: 'Spark body',
      hint: 'Hint body',
    });

    const { generateStorySpark } = await import('./generateStorySpark');
    await generateStorySpark(validInput, { signal: abort.signal });

    const callArgs = mockCallJson.mock.calls[0]?.[1];
    expect(callArgs).toMatchObject({ signal: abort.signal });
  });

  it('rejects invalid payloads', async () => {
    const { generateStorySpark } = await import('./generateStorySpark');

    await expect(generateStorySpark({})).rejects.toThrow();
    expect(mockCallJson).not.toHaveBeenCalled();
  });
});
