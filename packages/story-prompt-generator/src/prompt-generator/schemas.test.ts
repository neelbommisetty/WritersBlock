import { describe, expect, it } from 'vitest';

import { PromptGenInput, PromptGenOutput } from './schemas';

describe('PromptGenInput schema', () => {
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
    const result = PromptGenInput.parse({
      ...baseInput,
      creativity: 'experimental',
      perspective: 'first',
      audience: 'Young adult readers',
      includeHint: false,
    });

    expect(result.creativity).toBe('experimental');
    expect(result.perspective).toBe('first');
    expect(result.includeHint).toBe(false);
  });

  it('applies defaults when optional fields are omitted', () => {
    const result = PromptGenInput.parse(baseInput);
    expect(result.creativity).toBe('balanced');
    expect(result.perspective).toBe('third');
    expect(result.includeHint).toBe(true);
  });

  it('rejects missing plot point information', () => {
    expect(() =>
      PromptGenInput.parse({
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

describe('PromptGenOutput schema', () => {
  it('accepts valid AI responses', () => {
    const output = PromptGenOutput.parse({
      title: 'Shadows on the Pier',
      prompt: 'Write a mystery set on a foggy dock.',
      hint: 'Lean into the tension between loyalty and truth.',
    });

    expect(output.title).toBe('Shadows on the Pier');
  });

  it('rejects responses without a hint', () => {
    expect(() =>
      PromptGenOutput.parse({
        title: 'Untitled Case',
        prompt: 'Investigate the missing heirloom.',
      }),
    ).toThrow();
  });
});
