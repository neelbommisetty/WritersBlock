import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCallJson = vi.fn();
const mockGetModelFor = vi.fn();

vi.mock('@writers-block/ai-core', () => ({
  callJson: (...args: unknown[]) => mockCallJson(...args),
}));

vi.mock('@writers-block/ai-providers', () => ({
  getModelFor: (...args: unknown[]) => mockGetModelFor(...args),
}));

describe('storyDraftAdherence', () => {
  beforeEach(() => {
    mockCallJson.mockReset();
    mockGetModelFor.mockReset();
    mockGetModelFor.mockReturnValue({
      name: 'test-model',
      caps: { modes: ['json'] },
      call: vi.fn(),
    });
  });

  const validContext = {
    genre: {
      id: 'mystery.classic',
      name: 'Mystery',
      description: 'Investigations and hidden motives.',
    },
    plotPoint: {
      id: 'plot-secret',
      plotPoint: 'Secret Revealed',
      premise: 'A buried truth crawls back to the surface.',
      conflict: 'Loyalties crumble as the truth spreads.',
    },
    worldSetting: {
      id: 'fog_harbor',
      name: 'Fog Harbor',
      description: 'A quiet coastal town cloaked in mist.',
      worldTime: 'Modern',
    },
  } as const;

  const validDraft = {
    plainText: 'The fog rolled in as Detective Miller arrived at the harbor. The old lighthouse keeper had a secret that would change everything.',
  } as const;

  it('returns adherence evaluation result from AI call', async () => {
    const mockBreakdown = {
      genre: {
        status: 'worksWell' as const,
        rationale: 'The mystery genre tone is well-established.',
        tip: null,
      },
      plotPoint: {
        status: 'partially' as const,
        rationale: 'The secret is hinted at but not fully revealed.',
        tip: 'Make the secret revelation more explicit.',
      },
      worldSetting: {
        status: 'worksWell' as const,
        rationale: 'The fog harbor setting is vividly described.',
        tip: null,
      },
    };

    mockCallJson.mockResolvedValue(mockBreakdown);

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');
    const result = await storyDraftAdherence(
      {
        context: validContext,
        draftContent: validDraft,
      },
      {
        providerOverride: 'openai.test',
      },
    );

    expect(mockGetModelFor).toHaveBeenCalledWith('storyDraftAdherence', 'openai.test');
    expect(mockCallJson).toHaveBeenCalledTimes(1);
    expect(mockCallJson.mock.calls[0]?.[1]).toMatchObject({
      schema: expect.any(Object),
    });

    expect(result.promptAdherenceScore).toBeGreaterThanOrEqual(0);
    expect(result.promptAdherenceScore).toBeLessThanOrEqual(10);
    expect(result.breakdown).toEqual(mockBreakdown);
    expect(result.metadata.model).toBe('test-model');
    expect(result.metadata.source).toBe('story-evaluation-engine');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('throws error when draft is too short', async () => {
    const shortDraft = {
      plainText: 'Too short',
    };

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');

    await expect(
      storyDraftAdherence({
        context: validContext,
        draftContent: shortDraft,
      }),
    ).rejects.toThrow('at least 50 characters');

    expect(mockCallJson).not.toHaveBeenCalled();
  });

  it('throws error when draft is empty', async () => {
    const emptyDraft = {
      plainText: '   ',
    };

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');

    await expect(
      storyDraftAdherence({
        context: validContext,
        draftContent: emptyDraft,
      }),
    ).rejects.toThrow('at least 50 characters');

    expect(mockCallJson).not.toHaveBeenCalled();
  });

  it('passes abort signal through to callJson', async () => {
    const abort = new AbortController();
    const mockBreakdown = {
      genre: { status: 'worksWell' as const, rationale: 'Good', tip: null },
      plotPoint: { status: 'worksWell' as const, rationale: 'Good', tip: null },
      worldSetting: { status: 'worksWell' as const, rationale: 'Good', tip: null },
    };

    mockCallJson.mockResolvedValue(mockBreakdown);

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');
    await storyDraftAdherence(
      {
        context: validContext,
        draftContent: validDraft,
      },
      { signal: abort.signal },
    );

    const callArgs = mockCallJson.mock.calls[0]?.[1];
    expect(callArgs).toMatchObject({ signal: abort.signal });
  });

  it('calculates correct weighted score', async () => {
    const mockBreakdown = {
      genre: { status: 'worksWell' as const, rationale: 'Perfect', tip: null },
      plotPoint: { status: 'partially' as const, rationale: 'Partial', tip: 'Improve plot' },
      worldSetting: { status: 'missing' as const, rationale: 'Missing', tip: 'Add world details' },
    };

    mockCallJson.mockResolvedValue(mockBreakdown);

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');
    const result = await storyDraftAdherence({
      context: validContext,
      draftContent: validDraft,
    });

    // (1.0 * 0.4) + (0.6 * 0.35) + (0.2 * 0.25) = 0.4 + 0.21 + 0.05 = 0.66
    // 0.66 * 10 = 6.6
    expect(result.promptAdherenceScore).toBe(6.6);
  });

  it('propagates errors from AI call', async () => {
    const error = new Error('AI call failed');
    mockCallJson.mockRejectedValue(error);

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');

    await expect(
      storyDraftAdherence({
        context: validContext,
        draftContent: validDraft,
      }),
    ).rejects.toThrow('AI call failed');
  });

  it('handles draft with exactly minimum length', async () => {
    const minLengthDraft = {
      plainText: 'A'.repeat(50),
    };

    const mockBreakdown = {
      genre: { status: 'worksWell' as const, rationale: 'Good', tip: null },
      plotPoint: { status: 'worksWell' as const, rationale: 'Good', tip: null },
      worldSetting: { status: 'worksWell' as const, rationale: 'Good', tip: null },
    };

    mockCallJson.mockResolvedValue(mockBreakdown);

    const { storyDraftAdherence } = await import('./storyDraftAdherence.js');
    const result = await storyDraftAdherence({
      context: validContext,
      draftContent: minLengthDraft,
    });

    expect(result).toBeDefined();
    expect(mockCallJson).toHaveBeenCalled();
  });
});

