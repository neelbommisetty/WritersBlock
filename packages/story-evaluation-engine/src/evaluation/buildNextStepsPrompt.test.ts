import { describe, expect, it } from 'vitest';

import { buildNextStepsPrompt } from './buildNextStepsPrompt.js';
import type { AdherenceResult, DraftContent, EvaluationContext } from './types.js';

const baseDraft: DraftContent = {
  plainText: 'The detective arrived at the scene. Something was not right.',
};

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
  },
  worldSetting: {
    id: 'fog_harbor',
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
  },
};

const baseAdherenceResult: AdherenceResult = {
  promptAdherenceScore: 6.6,
  breakdown: {
    genre: { status: 'worksWell', rationale: 'Genre is well-matched', tip: null },
    plotPoint: { status: 'partially', rationale: 'Plot point needs work', tip: 'Improve plot point' },
    worldSetting: { status: 'missing', rationale: 'World setting is absent', tip: 'Add world setting' },
  },
  metadata: { durationMs: 320, source: 'test' },
  durationMs: 320,
};

describe('buildNextStepsPrompt', () => {
  it('produces a structured next steps prompt without context', () => {
    const prompt = buildNextStepsPrompt(baseDraft);

    expect(prompt).toContain('writing coach providing next-step suggestions');
    expect(prompt).toContain('**Draft content:**');
    expect(prompt).toContain(baseDraft.plainText);
    expect(prompt).toContain('No specific story spark context is available');
    expect(prompt).toContain('general writing guidance');
  });

  it('includes story spark context when provided', () => {
    const prompt = buildNextStepsPrompt(baseDraft, baseContext);

    expect(prompt).toContain('**Story spark context:**');
    expect(prompt).toContain('Genre: Mystery - Investigations and hidden motives.');
    expect(prompt).toContain('Plot Point: Secret Revealed - A buried truth crawls back to the surface.');
    expect(prompt).toContain('World Setting: Fog Harbor - A quiet coastal town cloaked in mist.');
    expect(prompt).not.toContain('No specific story spark context');
  });

  it('includes adherence evaluation results when provided', () => {
    const prompt = buildNextStepsPrompt(baseDraft, baseContext, baseAdherenceResult);

    expect(prompt).toContain('**Adherence evaluation results:**');
    expect(prompt).toContain('Genre: worksWell - Genre is well-matched');
    expect(prompt).toContain('Plot Point: partially - Plot point needs work');
    expect(prompt).toContain('World Setting: missing - World setting is absent');
  });

  it('includes all example next step buckets', () => {
    const prompt = buildNextStepsPrompt(baseDraft);

    expect(prompt).toContain('example category names');
    expect(prompt).toContain('refine the draft');
    expect(prompt).toContain('build characters');
    expect(prompt).toContain('world building');
    expect(prompt).toContain('build on plot');
    expect(prompt).toContain('define stakes & conflict');
    expect(prompt).toContain('outline the story');
    expect(prompt).toContain('write the story');
    expect(prompt).toContain('custom category name');
  });

  it('includes JSON structure requirement', () => {
    const prompt = buildNextStepsPrompt(baseDraft);

    expect(prompt).toContain('JSON object');
    expect(prompt).toContain('"suggestions"');
    expect(prompt).toContain('"bucket"');
    expect(prompt).toContain('"tip"');
    expect(prompt).toContain('Example format');
  });

  it('adapts guidance when context is missing', () => {
    const prompt = buildNextStepsPrompt(baseDraft);

    expect(prompt).toContain('Generally helpful for story development');
    expect(prompt).not.toContain('Aligned with the story spark context');
  });

  it('includes context-specific guidance when context is provided', () => {
    const prompt = buildNextStepsPrompt(baseDraft, baseContext);

    expect(prompt).toContain('Aligned with the story spark context');
    expect(prompt).toContain('alignment with the story spark');
  });

  it('includes adherence-specific guidance when adherence result is provided', () => {
    const prompt = buildNextStepsPrompt(baseDraft, baseContext, baseAdherenceResult);

    expect(prompt).toContain('Address areas identified in the adherence evaluation');
    expect(prompt).toContain('alignment with the story spark');
  });

  it('handles prompt with all optional fields', () => {
    const prompt = buildNextStepsPrompt(baseDraft, baseContext, baseAdherenceResult);

    expect(prompt).toContain('Draft content:');
    expect(prompt).toContain('Story spark context:');
    expect(prompt).toContain('Adherence evaluation results:');
    expect(prompt).toContain('Actionable and specific');
  });

  it('instructs to provide up to 3 suggestions ordered by priority', () => {
    const prompt = buildNextStepsPrompt(baseDraft);

    expect(prompt).toContain('suggest up to 3 next steps');
    expect(prompt).toContain('Order your suggestions by priority');
    expect(prompt).toContain('most immediate next step first');
  });

  it('instructs to provide comprehensive tips', () => {
    const prompt = buildNextStepsPrompt(baseDraft);

    expect(prompt).toContain('comprehensive yet concise');
    expect(prompt).toContain('detailed, actionable guidance');
    expect(prompt).not.toContain('1-2 sentences');
  });
});

