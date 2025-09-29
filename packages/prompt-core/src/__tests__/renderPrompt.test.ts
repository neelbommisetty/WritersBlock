import { describe, expect, it } from 'vitest';
import { render_prompt } from '../render_prompt';
import type { Genre, PlotPoint, WorldSetting } from '../types';

import genresCatalog from '../../../../data/presets/genres.json';
import plotPointsCatalog from '../../../../data/presets/plot-points.json';
import worldSettingsCatalog from '../../../../data/presets/world-settings.json';

const genre: Genre = {
  genre: 'Mystery / Thriller',
  voiceHints: ['tight', 'observant', 'taut', 'cautious'],
  motifs: ['secrets', 'alibis', 'false leads'],
};

const plotPoint: PlotPoint = {
  id: 'plot_secret_past',
  plotPoint: 'Secrets from the Past',
  premise: 'A hidden history resurfaces unexpectedly.',
  conflict: 'The revelation threatens relationships and stability.',
  novelty: 'traditional',
  stakes: 'If the truth spreads, reputations—and livelihoods—will fall.',
};

const setting: WorldSetting = {
  setting: 'Elite University Campus',
  description:
    'Ivy-choked halls, whispering libraries, and after-hours societies where ambition outlasts the lights.',
  worldTime: 'Modern',
  scale: 'Community / City',
  worldType: 'Realistic',
  texture: ['hushed', 'shadowed', 'orderly'],
  placeKeywords: ['quad', 'archive', 'faculty row', 'ivy'],
  worldRulesBlurb: 'Status counts as currency; silence costs extra.',
};

describe('render_prompt', () => {
  it('produces between two and four sentences', () => {
    const output = render_prompt(genre, plotPoint, setting, 7);
    const sentences = output.split(/(?<=[.!?])\s+/).filter(Boolean);
    expect(sentences.length).toBeGreaterThanOrEqual(2);
    expect(sentences.length).toBeLessThanOrEqual(4);
  });

  it('includes premise and conflict content', () => {
    const output = render_prompt(genre, plotPoint, setting, 11);
    expect(output.toLowerCase()).toContain('hidden history resurfaces unexpectedly');
    expect(output.toLowerCase()).toContain('revelation threatens relationships');
  });

  it('avoids instructional phrasing', () => {
    const output = render_prompt(genre, plotPoint, setting, 3);
    expect(output.toLowerCase()).not.toContain('you are writing');
  });

  it('does not repeat the setting title twice', () => {
    const output = render_prompt(genre, plotPoint, setting, 19);
    const occurrences = output.split(setting.setting ?? '').length - 1;
    expect(occurrences).toBeLessThanOrEqual(1);
  });

  it('handles missing optional fields gracefully', () => {
    const minimalGenre: Genre = { genre: 'Fantasy' };
    const minimalPlot: PlotPoint = {
      id: 'premise_only',
      plotPoint: 'Bare Premise',
      premise: 'A wanderer arrives at a forgotten gate.',
      conflict: 'The gatekeepers resist every question.',
      novelty: 'novel',
    };
    const minimalSetting: WorldSetting = {
      setting: 'Hidden Valley',
      description: 'Mist-laced slopes surround a silent valley.',
      worldTime: 'Timeless',
      scale: 'Valley',
      worldType: 'Mythic',
    };

    const output = render_prompt(minimalGenre, minimalPlot, minimalSetting, 5);
    expect(output.split(/(?<=[.!?])\s+/).filter(Boolean).length).toBeGreaterThanOrEqual(2);
    expect(output).toContain('wanderer arrives at a forgotten gate');
  });

  it('is deterministic when a seed is provided', () => {
    const first = render_prompt(genre, plotPoint, setting, 42);
    const second = render_prompt(genre, plotPoint, setting, 42);
    const third = render_prompt(genre, plotPoint, setting, 43);

    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });
});

describe('preset data compatibility', () => {
  const datasetGenres = (genresCatalog as { genres?: Genre[] }).genres ?? [];
  const datasetPlotPoints = (plotPointsCatalog as { plotPoints?: PlotPoint[] }).plotPoints ?? [];
  const datasetWorldSettings = (worldSettingsCatalog as { worldSettings?: WorldSetting[] }).worldSettings ?? [];

  const referenceGenre = datasetGenres[0] ?? genre;
  const referencePlotPoint = datasetPlotPoints[0] ?? plotPoint;
  const referenceSetting = datasetWorldSettings[0] ?? setting;

  it('generates prompts for every genre preset', () => {
    expect(datasetGenres.length).toBeGreaterThan(0);
    for (const entry of datasetGenres) {
      const output = render_prompt(entry, referencePlotPoint, referenceSetting, 1);
      expect(output).toMatch(/\w/);
    }
  });

  it('generates prompts for every plot point preset', () => {
    expect(datasetPlotPoints.length).toBeGreaterThan(0);
    for (const entry of datasetPlotPoints) {
      const output = render_prompt(referenceGenre, entry, referenceSetting, 2);
      expect(output).toMatch(/\w/);
    }
  });

  it('generates prompts for every world setting preset', () => {
    expect(datasetWorldSettings.length).toBeGreaterThan(0);
    for (const entry of datasetWorldSettings) {
      const output = render_prompt(referenceGenre, referencePlotPoint, entry, 3);
      expect(output).toMatch(/\w/);
    }
  });
});
