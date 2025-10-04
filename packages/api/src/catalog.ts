import type { Genre, PlotPoint, WorldSetting, PromptCatalogs as CorePromptCatalogs } from '@writers-block/prompt-core';
import { getPromptCatalogs as getCoreCatalogs } from '@writers-block/prompt-core';

export type PromptCatalogs = CorePromptCatalogs;

const catalogs = getCoreCatalogs();

function cloneCatalogItems<T>(items: T[]): T[] {
  return items.map((item) => ({ ...(item as object) }) as T);
}

export function getCatalogs(): PromptCatalogs {
  return {
    genres: cloneCatalogItems(catalogs.genres),
    plotPoints: cloneCatalogItems(catalogs.plotPoints),
    settings: cloneCatalogItems(catalogs.settings),
  };
}

export function findGenreById(id: string): Genre | undefined {
  return catalogs.genres.find((genre) => genre.id === id);
}

export function findPlotPointById(id: string): PlotPoint | undefined {
  return catalogs.plotPoints.find((plotPoint) => plotPoint.id === id);
}

export function findSettingById(id: string): WorldSetting | undefined {
  return catalogs.settings.find((setting) => setting.id === id);
}
