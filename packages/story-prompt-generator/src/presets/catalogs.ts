import { readFileSync } from 'node:fs';

import {
  GenresFileSchema,
  PlotPointsFileSchema,
  WorldSettingsFileSchema,
  type Genre,
  type PlotPoint,
  type PromptCatalogs,
  type WorldSetting,
} from './schema.js';

type Parser<T> = (value: unknown) => T;

type FileParser<T> = {
  fileName: string;
  parser: Parser<T>;
};

const structuredCloneFn: (<T>(value: T) => T) | undefined =
  (globalThis as { structuredClone?: <T>(value: T) => T }).structuredClone;

function cloneValue<T>(value: T): T {
  if (typeof structuredCloneFn === 'function') {
    return structuredCloneFn(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
}

function readPresetFile<T>({ fileName, parser }: FileParser<T>): T {
  const candidateUrls = [
    new URL(`./${fileName}`, import.meta.url),
    new URL(`./presets/${fileName}`, import.meta.url),
  ];

  for (const fileUrl of candidateUrls) {
    try {
      const fileContents = readFileSync(fileUrl, 'utf-8');
      const rawData = JSON.parse(fileContents) as unknown;
      return parser(rawData);
    } catch (error) {
      if ((error as NodeJS.ErrnoException | undefined)?.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  throw new Error(`Unable to locate preset file "${fileName}" relative to ${import.meta.url}.`);
}

function cloneList<T>(items: readonly T[]): T[] {
  return items.map((item) => cloneValue(item));
}

function loadCatalogsFromDisk(): PromptCatalogs {
  const genres = readPresetFile({ fileName: 'genres.json', parser: (value) => GenresFileSchema.parse(value).genres });
  const plotPoints = readPresetFile({
    fileName: 'plot-points.json',
    parser: (value) => PlotPointsFileSchema.parse(value).plotPoints,
  });
  const settings = readPresetFile({
    fileName: 'world-settings.json',
    parser: (value) => WorldSettingsFileSchema.parse(value).worldSettings,
  });

  return {
    genres,
    plotPoints,
    settings,
  };
}

const cachedCatalogs = loadCatalogsFromDisk();

export function getPresetCatalogs(): PromptCatalogs {
  return {
    genres: cloneList(cachedCatalogs.genres),
    plotPoints: cloneList(cachedCatalogs.plotPoints),
    settings: cloneList(cachedCatalogs.settings),
  };
}

export function listGenres(): Genre[] {
  return cloneList(cachedCatalogs.genres);
}

export function listPlotPoints(): PlotPoint[] {
  return cloneList(cachedCatalogs.plotPoints);
}

export function listWorldSettings(): WorldSetting[] {
  return cloneList(cachedCatalogs.settings);
}

export function findGenreById(id: string): Genre | undefined {
  return cachedCatalogs.genres.find((genre) => genre.id === id);
}

export function findPlotPointById(id: string): PlotPoint | undefined {
  return cachedCatalogs.plotPoints.find((plotPoint) => plotPoint.id === id);
}

export function findWorldSettingById(id: string): WorldSetting | undefined {
  return cachedCatalogs.settings.find((setting) => setting.id === id);
}
