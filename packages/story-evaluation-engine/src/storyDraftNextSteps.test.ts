import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCallJson = vi.fn();
const mockGetModelFor = vi.fn();

vi.mock('@writers-block/ai-core', () => ({
  callJson: (...args: unknown[]) => mockCallJson(...args),
}));

vi.mock('@writers-block/ai-providers', () => ({
  getModelFor: (...args: unknown[]) => mockGetModelFor(...args),
}));

describe('storyDraftNextSteps', () => {
  beforeEach(() => {
    mockCallJson.mockReset();
    mockGetModelFor.mockReset();
    mockGetModelFor.mockReturnValue({
      name: 'test-model',
      caps: { modes: ['json'] },
      call: vi.fn(),
    });
  });

  const validDraft = {
    plainText: 'The detective arrived at the scene. Something was not right. The old lighthouse keeper had a secret.',
  } as const;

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
    },
    worldSetting: {
      id: 'fog_harbor',
      name: 'Fog Harbor',
      description: 'A quiet coastal town cloaked in mist.',
    },
  } as const;

  const mockSuggestions = [
    {
      bucket: 'refine the draft',
      tip: 'Tighten the central spark into one vivid sentence.',
    },
    {
      bucket: 'build characters',
      tip: 'Add a contrasting trait that pushes your protagonist.',
    },
    {
      bucket: 'define stakes & conflict',
      tip: 'Spell out what happens if the plan fails.',
    },
  ] as const;

  it('returns next steps suggestions from AI call', async () => {
    mockCallJson.mockResolvedValue({ suggestions: mockSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps(
      {
        draftContent: validDraft,
      },
      {
        providerOverride: 'anthropic.test',
      },
    );

    expect(mockGetModelFor).toHaveBeenCalledWith('storyDraftNextSteps', 'anthropic.test');
    expect(mockCallJson).toHaveBeenCalledTimes(1);
    expect(result.nextSteps).toHaveLength(3);
    expect(result.nextSteps[0]).toMatchObject({
      bucket: 'refine the draft',
      tip: expect.any(String),
    });
    expect(result.metadata.model).toBe('test-model');
    expect(result.metadata.source).toBe('story-evaluation-engine');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('works without story spark context', async () => {
    mockCallJson.mockResolvedValue({ suggestions: mockSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: validDraft,
    });

    expect(result.nextSteps).toBeDefined();
    expect(result.nextSteps.length).toBeGreaterThan(0);
    expect(mockCallJson).toHaveBeenCalled();
  });

  it('works with story spark context', async () => {
    mockCallJson.mockResolvedValue({ suggestions: mockSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: validDraft,
      context: validContext,
    });

    expect(result.nextSteps).toBeDefined();
    expect(mockCallJson).toHaveBeenCalled();
  });

  it('works with adherence result', async () => {
    const adherenceResult = {
      promptAdherenceScore: 6.6,
      breakdown: {
        genre: { status: 'worksWell' as const, rationale: 'Good genre', tip: null },
        plotPoint: { status: 'partially' as const, rationale: 'Partial plot', tip: 'Improve plot' },
        worldSetting: { status: 'missing' as const, rationale: 'Missing setting', tip: 'Add setting' },
      },
      metadata: { durationMs: 320, source: 'test' },
      durationMs: 320,
    };

    mockCallJson.mockResolvedValue({ suggestions: mockSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: validDraft,
      context: validContext,
      adherenceResult,
    });

    expect(result.nextSteps).toBeDefined();
    expect(mockCallJson).toHaveBeenCalled();
  });

  it('throws error when draft is too short', async () => {
    const shortDraft = {
      plainText: 'Too short',
    };

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');

    await expect(
      storyDraftNextSteps({
        draftContent: shortDraft,
      }),
    ).rejects.toThrow('at least 50 characters');

    expect(mockCallJson).not.toHaveBeenCalled();
  });

  it('passes abort signal through to callJson', async () => {
    const abort = new AbortController();
    mockCallJson.mockResolvedValue({ suggestions: mockSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    await storyDraftNextSteps(
      {
        draftContent: validDraft,
      },
      { signal: abort.signal },
    );

    const callArgs = mockCallJson.mock.calls[0]?.[1];
    expect(callArgs).toMatchObject({ signal: abort.signal });
  });

  it('accepts custom bucket names', async () => {
    const customSuggestions = [
      {
        bucket: 'custom category',
        tip: 'This uses a custom bucket name',
      },
      {
        bucket: 'another custom bucket',
        tip: 'This also uses a custom bucket',
      },
    ];

    mockCallJson.mockResolvedValue({ suggestions: customSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: validDraft,
    });

    // Custom buckets should be accepted as-is
    expect(result.nextSteps[0].bucket).toBe('custom category');
    expect(result.nextSteps[0].tip).toBe('This uses a custom bucket name');
    expect(result.nextSteps[1].bucket).toBe('another custom bucket');
  });

  it('propagates errors from AI call', async () => {
    const error = new Error('AI call failed');
    mockCallJson.mockRejectedValue(error);

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');

    await expect(
      storyDraftNextSteps({
        draftContent: validDraft,
      }),
    ).rejects.toThrow('AI call failed');
  });

  it('handles draft with exactly minimum length', async () => {
    const minLengthDraft = {
      plainText: 'A'.repeat(50),
    };

    mockCallJson.mockResolvedValue({ suggestions: mockSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: minLengthDraft,
    });

    expect(result).toBeDefined();
    expect(mockCallJson).toHaveBeenCalled();
  });

  it('handles single suggestion response', async () => {
    const singleSuggestion = [
      {
        bucket: 'write the story',
        tip: 'Continue writing the next scene.',
      },
    ];

    mockCallJson.mockResolvedValue({ suggestions: singleSuggestion });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: validDraft,
    });

    expect(result.nextSteps).toHaveLength(1);
    expect(result.nextSteps[0].bucket).toBe('write the story');
  });

  it('accepts up to 3 suggestions', async () => {
    const threeSuggestions = [
      {
        bucket: 'refine the draft',
        tip: 'First suggestion',
      },
      {
        bucket: 'build characters',
        tip: 'Second suggestion',
      },
      {
        bucket: 'custom category',
        tip: 'Third suggestion with custom bucket',
      },
    ];

    mockCallJson.mockResolvedValue({ suggestions: threeSuggestions });

    const { storyDraftNextSteps } = await import('./storyDraftNextSteps.js');
    const result = await storyDraftNextSteps({
      draftContent: validDraft,
    });

    expect(result.nextSteps).toHaveLength(3);
    expect(result.nextSteps[0].bucket).toBe('refine the draft');
    expect(result.nextSteps[2].bucket).toBe('custom category');
  });
});

