import { readFileSync } from 'node:fs';

import type { Genre, PlotPoint, WorldSetting } from './types';

export interface PromptCatalogs {
  genres: Genre[];
  plotPoints: PlotPoint[];
  settings: WorldSetting[];
}

type GenreFile = { genres?: Genre[] };
type PlotPointFile = { plotPoints?: PlotPoint[] };
type SettingFile = { worldSettings?: WorldSetting[] };

function readPresetFile<T>(fileName: string): T {
  const fileUrl = new URL(`./presets/${fileName}`, import.meta.url);
  const fileContents = readFileSync(fileUrl, 'utf-8');
  return JSON.parse(fileContents) as T;
}

function cloneList<T>(items: T[]): T[] {
  return items.map((item) => ({ ...(item as object) }) as T);
}

function loadCatalogsFromDisk(): PromptCatalogs {
  const genresFile = readPresetFile<GenreFile>('genres.json');
  const plotPointsFile = readPresetFile<PlotPointFile>('plot-points.json');
  const settingsFile = readPresetFile<SettingFile>('world-settings.json');

  return {
    genres: cloneList(genresFile.genres ?? []),
    plotPoints: cloneList(plotPointsFile.plotPoints ?? []),
    settings: cloneList(settingsFile.worldSettings ?? []),
  };
}

const cachedCatalogs = loadCatalogsFromDisk();

export function getPromptCatalogs(): PromptCatalogs {
  return {
    genres: cloneList(cachedCatalogs.genres),
    plotPoints: cloneList(cachedCatalogs.plotPoints),
    settings: cloneList(cachedCatalogs.settings),
  };
}

export function findGenreById(id: string): Genre | undefined {
  return cachedCatalogs.genres.find((genre) => genre.id === id);
}

export function findPlotPointById(id: string): PlotPoint | undefined {
  return cachedCatalogs.plotPoints.find((plotPoint) => plotPoint.id === id);
}

export function findSettingById(id: string): WorldSetting | undefined {
  return cachedCatalogs.settings.find((setting) => setting.id === id);
}
