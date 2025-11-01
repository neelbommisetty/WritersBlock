import { describe, expect, it } from 'vitest';

import { buildAdherencePrompt } from './buildAdherencePrompt.js';
import type { DraftContent, EvaluationContext } from './types.js';

const baseContext: EvaluationContext = {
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
    novelty: 'traditional',
  },
  worldSetting: {
    id: 'fog_harbor',
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
    worldTime: 'Modern',
    scale: 'Town',
    worldType: 'Realistic',
    novelty: 'traditional',
  },
};

const baseDraft: DraftContent = {
  plainText: 'The fog rolled in as Detective Miller arrived at the harbor. The old lighthouse keeper had a secret that would change everything.',
};

describe('buildAdherencePrompt', () => {
  it('produces a structured evaluation prompt', () => {
    const prompt = buildAdherencePrompt(baseContext, baseDraft);

    expect(prompt).toContain('evaluating a story draft for adherence to a story spark');
    expect(prompt).toContain('**Genre**: Mystery: Investigations and hidden motives.');
    expect(prompt).toContain('**Plot Point**: Secret Revealed - A buried truth crawls back to the surface.');
    expect(prompt).toContain('Conflict: Loyalties crumble as the truth spreads.');
    expect(prompt).toContain('**World Setting**: Fog Harbor: A quiet coastal town cloaked in mist.');
    expect(prompt).toContain('(Modern)');
    expect(prompt).toContain(baseDraft.plainText);
  });

  it('includes status evaluation criteria', () => {
    const prompt = buildAdherencePrompt(baseContext, baseDraft);

    expect(prompt).toContain('worksWell');
    expect(prompt).toContain('partially');
    expect(prompt).toContain('missing');
    expect(prompt).toContain('meaningful way');
    expect(prompt).toContain('could be strengthened');
  });

  it('includes JSON structure requirement', () => {
    const prompt = buildAdherencePrompt(baseContext, baseDraft);

    expect(prompt).toContain('JSON object');
    expect(prompt).toContain('"genre"');
    expect(prompt).toContain('"plotPoint"');
    expect(prompt).toContain('"worldSetting"');
    expect(prompt).toContain('"status"');
    expect(prompt).toContain('"rationale"');
    expect(prompt).toContain('"tip"');
  });

  it('handles context without optional fields', () => {
    const minimalContext: EvaluationContext = {
      genre: {
        id: 'test.genre',
        name: 'Test Genre',
        description: 'Test description',
      },
      plotPoint: {
        id: 'test.plot',
        plotPoint: 'Test Plot',
        premise: 'Test premise',
      },
      worldSetting: {
        id: 'test.setting',
        name: 'Test Setting',
        description: 'Test setting description',
      },
    };

    const prompt = buildAdherencePrompt(minimalContext, baseDraft);

    expect(prompt).toContain('**Genre**: Test Genre: Test description');
    expect(prompt).toContain('**Plot Point**: Test Plot - Test premise');
    expect(prompt).not.toContain('Conflict:');
    // The prompt template always includes parentheses in the JSON structure, so we check for specific ones
    // Check that it doesn't contain worldTime in parentheses (since worldTime is optional)
    const worldTimeMatch = prompt.match(/\([^)]*worldTime[^)]*\)/i);
    expect(worldTimeMatch).toBeNull();
  });

  it('includes draft content in the prompt', () => {
    const customDraft: DraftContent = {
      plainText: 'A completely different draft text.',
    };

    const prompt = buildAdherencePrompt(baseContext, customDraft);

    expect(prompt).toContain('**Draft to evaluate:**');
    expect(prompt).toContain('A completely different draft text.');
  });

  it('handles long draft content', () => {
    const longDraft: DraftContent = {
      plainText: 'A'.repeat(1000),
    };

    const prompt = buildAdherencePrompt(baseContext, longDraft);

    expect(prompt).toContain('A'.repeat(1000));
  });
});

