import { describe, expect, it } from 'vitest';

import genresCatalog from '../../../../data/presets/genres.json';
import plotPointsCatalog from '../../../../data/presets/plot-points.json';
import worldSettingsCatalog from '../../../../data/presets/world-settings.json';

import { generatePromptBatch } from '../batch';
import type { Genre, PlotPoint, WorldSetting } from '../types';

describe('generatePromptBatch', () => {
  const datasetGenres = (genresCatalog as { genres?: Genre[] }).genres ?? [];
  const datasetPlotPoints = (plotPointsCatalog as { plotPoints?: PlotPoint[] }).plotPoints ?? [];
  const datasetWorldSettings = (worldSettingsCatalog as { worldSettings?: WorldSetting[] }).worldSettings ?? [];

  it('returns an empty array when any catalog is missing entries', () => {
    expect(
      generatePromptBatch(
        { genres: [], plotPoints: datasetPlotPoints, settings: datasetWorldSettings },
        { count: 5 },
      ),
    ).toEqual([]);
    expect(
      generatePromptBatch(
        { genres: datasetGenres, plotPoints: [], settings: datasetWorldSettings },
        { count: 5 },
      ),
    ).toEqual([]);
    expect(
      generatePromptBatch(
        { genres: datasetGenres, plotPoints: datasetPlotPoints, settings: [] },
        { count: 5 },
      ),
    ).toEqual([]);
  });

  it('produces deterministic batches when a seed is provided', () => {
    const first = generatePromptBatch(
      { genres: datasetGenres, plotPoints: datasetPlotPoints, settings: datasetWorldSettings },
      { count: 3, seed: 7 },
    );
    const second = generatePromptBatch(
      { genres: datasetGenres, plotPoints: datasetPlotPoints, settings: datasetWorldSettings },
      { count: 3, seed: 7 },
    );
    const third = generatePromptBatch(
      { genres: datasetGenres, plotPoints: datasetPlotPoints, settings: datasetWorldSettings },
      { count: 3, seed: 8 },
    );

    expect(first).toHaveLength(3);
    expect(second).toHaveLength(3);
    expect(first.map((item) => item.prompt)).toEqual(second.map((item) => item.prompt));
    expect(first.map((item) => item.seed)).toEqual([7, 8, 9]);
    expect(third.map((item) => item.prompt)).not.toEqual(first.map((item) => item.prompt));
  });

  it('iterates the cartesian product when requested', () => {
    const sampleGenres = datasetGenres.slice(0, 2);
    const samplePlotPoints = datasetPlotPoints.slice(0, 2);
    const sampleSettings = datasetWorldSettings.slice(0, 1);

    const batch = generatePromptBatch(
      { genres: sampleGenres, plotPoints: samplePlotPoints, settings: sampleSettings },
      { mode: 'cartesian' },
    );

    expect(batch).toHaveLength(sampleGenres.length * samplePlotPoints.length * sampleSettings.length);
    const combinations = batch.map((item) => ({
      genre: item.genre.id ?? item.genre.genre,
      plot: item.plotPoint.id,
      setting: item.setting.id ?? item.setting.setting,
    }));

    expect(new Set(combinations.map((entry) => JSON.stringify(entry))).size).toBe(combinations.length);
  });
});
