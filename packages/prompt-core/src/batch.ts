import { render_prompt } from './render_prompt';
import { createRng } from './random';
import type { Genre, PlotPoint, WorldSetting } from './types';

export type PromptBatchMode = 'cartesian' | 'random';

export interface PromptBatchSource {
  genres: Genre[];
  plotPoints: PlotPoint[];
  settings: WorldSetting[];
}

export interface PromptBatchOptions {
  /**
   * Maximum number of prompts to generate. When omitted the behaviour depends on the mode:
   * - `cartesian`: generate the full cartesian product of the supplied catalogs.
   * - `random`: generate a sample sized to the largest catalog provided.
   */
  count?: number;
  /**
   * Seed used for deterministic catalogue sampling and prompt rendering. When provided the
   * same inputs will always produce the same batch ordering and prompt text.
   */
  seed?: number;
  /**
   * Strategy for sampling from the input catalogs.
   * - `cartesian`: iterate through every combination of genre, plot point, and setting.
   * - `random`: randomly sample combinations using the supplied seed (if any).
   */
  mode?: PromptBatchMode;
}

export interface PromptBatchItem {
  /** Zero-based position of the prompt in the generated batch. */
  index: number;
  /** Seed used when rendering the prompt, useful for reproducing individual entries. */
  seed: number;
  genre: Genre;
  plotPoint: PlotPoint;
  setting: WorldSetting;
  prompt: string;
}

function pickIndex(length: number, sample: () => number, fallbackIndex: number): number {
  if (length <= 0) {
    throw new Error('Cannot pick from an empty list.');
  }

  if (length === 1) {
    return 0;
  }

  const candidate = Math.floor(sample() * length);
  if (Number.isFinite(candidate) && candidate >= 0 && candidate < length) {
    return candidate;
  }

  return fallbackIndex % length;
}

function deriveCount(
  source: PromptBatchSource,
  options: PromptBatchOptions,
): { limit: number; mode: PromptBatchMode } {
  const mode = options.mode ?? 'random';
  if (mode === 'cartesian') {
    const total = source.genres.length * source.plotPoints.length * source.settings.length;
    if (total === 0) {
      return { limit: 0, mode };
    }

    if (typeof options.count === 'number' && options.count >= 0) {
      return { limit: Math.min(Math.floor(options.count), total), mode };
    }

    return { limit: total, mode };
  }

  const largestCatalogSize = Math.max(
    source.genres.length,
    source.plotPoints.length,
    source.settings.length,
  );
  const fallback = largestCatalogSize > 0 ? largestCatalogSize : 0;
  if (fallback === 0) {
    return { limit: 0, mode };
  }

  if (typeof options.count === 'number' && options.count >= 0) {
    return { limit: Math.floor(options.count), mode };
  }

  return { limit: fallback, mode };
}

function nextSeedFactory(options: PromptBatchOptions) {
  const seedRng = createRng(typeof options.seed === 'number' ? options.seed + 1 : undefined);
  return (index: number) => {
    if (typeof options.seed === 'number') {
      return options.seed + index;
    }

    const value = seedRng();
    return Math.floor(value * 1_000_000_000);
  };
}

export function generatePromptBatch(
  source: PromptBatchSource,
  options: PromptBatchOptions = {},
): PromptBatchItem[] {
  const safeSource: PromptBatchSource = {
    genres: Array.isArray(source.genres) ? source.genres : [],
    plotPoints: Array.isArray(source.plotPoints) ? source.plotPoints : [],
    settings: Array.isArray(source.settings) ? source.settings : [],
  };

  if (safeSource.genres.length === 0 || safeSource.plotPoints.length === 0 || safeSource.settings.length === 0) {
    return [];
  }

  const { limit, mode } = deriveCount(safeSource, options);
  if (limit <= 0) {
    return [];
  }

  const selectRng = createRng(options.seed);
  const nextSeed = nextSeedFactory(options);
  const items: PromptBatchItem[] = [];

  if (mode === 'cartesian') {
    let index = 0;
    outer: for (const genre of safeSource.genres) {
      for (const plotPoint of safeSource.plotPoints) {
        for (const setting of safeSource.settings) {
          if (index >= limit) {
            break outer;
          }
          const seed = nextSeed(index);
          const prompt = render_prompt(genre, plotPoint, setting, seed);
          items.push({ index, seed, genre, plotPoint, setting, prompt });
          index += 1;
        }
      }
    }
    return items;
  }

  for (let index = 0; index < limit; index += 1) {
    const genre = safeSource.genres[pickIndex(safeSource.genres.length, selectRng, index)];
    const plotPoint = safeSource.plotPoints[pickIndex(safeSource.plotPoints.length, selectRng, index)];
    const setting = safeSource.settings[pickIndex(safeSource.settings.length, selectRng, index)];
    const seed = nextSeed(index);
    const prompt = render_prompt(genre, plotPoint, setting, seed);
    items.push({ index, seed, genre, plotPoint, setting, prompt });
  }

  return items;
}
