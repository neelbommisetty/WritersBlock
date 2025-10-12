import { describe, expect, it } from 'vitest';

import { buildPromptInstruction } from './buildPromptInstruction';
import type { PromptGenInputType } from './schemas';

const baseInput: PromptGenInputType = {
  genre: {
    genre: 'Mystery',
    description: 'Investigations and hidden motives.',
    voiceHints: ['tense', 'observant'],
    motifs: ['secrets', 'betrayal'],
  },
  plotPoint: {
    id: 'plot-secret',
    plotPoint: 'Secret Revealed',
    premise: 'A buried truth crawls back to the surface.',
    conflict: 'Loyalties crumble as the truth spreads.',
    stakes: 'If the truth escapes, the town will fracture.',
    novelty: 'traditional',
  },
  setting: {
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
    worldTime: 'Modern',
    scale: 'Town',
    worldType: 'Realistic',
    placeKeywords: ['docks', 'lighthouse', 'inn'],
  },
  creativity: 'balanced',
  perspective: 'third',
  includeHint: true,
};

describe('buildPromptInstruction', () => {
  it('produces a structured instruction block', () => {
    const instruction = buildPromptInstruction(baseInput);
    const lines = instruction.split('\n');

    expect(lines[0]).toMatch(/^Story Prompt:/);
    expect(instruction).toContain('Premise: A buried truth crawls back to the surface.');
    expect(instruction).toContain('Conflict: Loyalties crumble as the truth spreads.');
    expect(instruction).toContain('Setting details: A quiet coastal town cloaked in mist.');
    expect(instruction).toMatch(/\*Hint: .*\*/);
    expect(instruction).toContain('Write a 2–3 sentence prompt under 120 words.');
    expect(instruction).toContain('Respond with a JSON object containing the string keys "title", "prompt", and "hint".');
  });

  it('adapts when hints are disabled', () => {
    const instruction = buildPromptInstruction({ ...baseInput, includeHint: false });
    expect(instruction).toMatch(/respond with "None" in the hint field/i);
  });

  it('mentions target audience when provided', () => {
    const instruction = buildPromptInstruction({ ...baseInput, audience: 'Teen readers' });
    expect(instruction).toMatch(/aim the writing at teen readers/i);
  });
});
