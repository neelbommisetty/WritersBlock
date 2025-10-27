import { describe, expect, it } from 'vitest';

import { StorySparkGenInput, StorySparkGenOutput } from './storySparkSchemas';

describe('StorySparkGenInput schema', () => {
  const baseInput = {
    genre: {
      id: 'mystery.classic',
      name: 'Mystery',
      description: 'Investigations and tension.',
    },
    plotPoint: {
      id: 'plot-secret',
      plotPoint: 'Secret Revealed',
      premise: 'A truth surfaces.',
      conflict: 'The fallout endangers allies.',
      novelty: 'traditional' as const,
    },
    setting: {
      id: 'coastal_town',
      name: 'Coastal Town',
      description: 'Fog-bound docks hide whispers.',
      worldTime: 'Modern',
      scale: 'Town',
      worldType: 'Realistic',
      novelty: 'traditional' as const,
    },
  };

  it('accepts a fully populated payload', () => {
    const result = StorySparkGenInput.parse({
      ...baseInput,
      includeHint: false,
    });

    expect(result.includeHint).toBe(false);
  });

  it('applies defaults when optional fields are omitted', () => {
    const result = StorySparkGenInput.parse(baseInput);
    expect(result.includeHint).toBe(true);
  });

  it('rejects missing plot point information', () => {
    expect(() =>
      StorySparkGenInput.parse({
        ...baseInput,
        plotPoint: {
          id: '',
          plotPoint: '',
          premise: '',
          conflict: '',
          novelty: 'traditional' as const,
        },
      }),
    ).toThrow();
  });
});

describe('StorySparkGenOutput schema', () => {
  it('accepts valid AI responses', () => {
    const output = StorySparkGenOutput.parse({
      title: 'Shadows on the Pier',
      spark: 'Write a mystery set on a foggy dock.',
      hint: 'Lean into the tension between loyalty and truth.',
    });

    expect(output.title).toBe('Shadows on the Pier');
  });

  it('rejects responses without a hint', () => {
    expect(() =>
      StorySparkGenOutput.parse({
        title: 'Untitled Case',
        spark: 'Investigate the missing heirloom.',
      }),
    ).toThrow();
  });
});
