import { describe, expect, it } from 'vitest';

import { buildStorySparkInstruction } from './buildStorySparkInstruction';
import type { StorySparkGenInputType } from './storySparkSchemas';

const baseInput: StorySparkGenInputType = {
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
  setting: {
    id: 'fog_harbor',
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
    worldTime: 'Modern',
    scale: 'Town',
    worldType: 'Realistic',
    novelty: 'traditional',
  },
  includeHint: true,
};

describe('buildStorySparkInstruction', () => {
  it('produces a structured instruction block', () => {
    const instruction = buildStorySparkInstruction(baseInput);
    const lines = instruction.split('\n');

    expect(lines[0]).toMatch(/^Story Spark:/);
    expect(instruction).toContain('Premise: A buried truth crawls back to the surface.');
    expect(instruction).toContain('Conflict: Loyalties crumble as the truth spreads.');
    expect(instruction).toContain('Setting details: A quiet coastal town cloaked in mist.');
    expect(instruction).toContain('Setting context: Modern · Town · Realistic.');
    expect(instruction).toMatch(/\*Hint: .*\*/);
    expect(instruction).toContain('Draft a 2–3 sentence spark under 120 words.');
    expect(instruction).toContain('Respond with a JSON object containing the string keys "title", "spark", and "hint".');
  });

  it('adapts when hints are disabled', () => {
    const instruction = buildStorySparkInstruction({ ...baseInput, includeHint: false });
    expect(instruction).toMatch(/respond with "None" in the hint field/i);
  });
});
