import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GenresFileSchema,
  PlotPointsFileSchema,
  WorldSettingsFileSchema,
  type Genre,
  type PlotPoint,
  type WorldSetting,
  NoveltySchema,
} from '@writers-block/story-prompt-generator';

import { prisma } from '../db/client.js';

type CatalogType = 'genres' | 'plotPoints' | 'worldSettings';

type FallbackCatalogs = {
  genres: Genre[];
  plotPoints: PlotPoint[];
  worldSettings: WorldSetting[];
};

let cachedFallbackCatalogs: FallbackCatalogs | undefined;

const loadFallbackCatalogs = (): FallbackCatalogs => {
  if (cachedFallbackCatalogs) {
    return cachedFallbackCatalogs;
  }

  const baseDir = dirname(fileURLToPath(import.meta.url));

  const readJson = <T>(relativePath: string, parser: (value: unknown) => T): T => {
    const candidatePaths = [
      join(baseDir, 'fallback', relativePath),
      join(baseDir, '..', 'src', 'catalog', 'fallback', relativePath),
    ];

    for (const filePath of candidatePaths) {
      try {
        const contents = readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(contents) as unknown;
        return parser(parsed);
      } catch (error) {
        if ((error as NodeJS.ErrnoException | undefined)?.code !== 'ENOENT') {
          throw error;
        }
      }
    }

    throw new Error(`Unable to locate fallback catalog file ${relativePath}`);
  };

  const genres = readJson('genres.json', (value) => GenresFileSchema.parse(value).genres);
  const plotPoints = readJson('plot-points.json', (value) => PlotPointsFileSchema.parse(value).plotPoints);
  const worldSettings = readJson('world-settings.json', (value) => WorldSettingsFileSchema.parse(value).worldSettings);

  cachedFallbackCatalogs = {
    genres,
    plotPoints,
    worldSettings,
  } satisfies FallbackCatalogs;

  return cachedFallbackCatalogs;
};

const shouldSeedCatalog = async (catalog: CatalogType): Promise<boolean> => {
  switch (catalog) {
    case 'genres':
      return (await prisma.genrePreset.count()) === 0;
    case 'plotPoints':
      return (await prisma.plotPointPreset.count()) === 0;
    case 'worldSettings':
      return (await prisma.worldSettingPreset.count()) === 0;
    default:
      return false;
  }
};

const seedCatalog = async (catalog: CatalogType, data: FallbackCatalogs): Promise<void> => {
  switch (catalog) {
    case 'genres':
      await prisma.genrePreset.createMany({
        data: data.genres.map((genre) => ({
          id: genre.id,
          name: genre.name,
          description: genre.description,
        })),
        skipDuplicates: true,
      });
      break;
    case 'plotPoints':
      await prisma.plotPointPreset.createMany({
        data: data.plotPoints.map((plotPoint) => ({
          id: plotPoint.id,
          plotPoint: plotPoint.plotPoint,
          premise: plotPoint.premise,
          conflict: plotPoint.conflict,
          novelty: plotPoint.novelty,
        })),
        skipDuplicates: true,
      });
      break;
    case 'worldSettings':
      await prisma.worldSettingPreset.createMany({
        data: data.worldSettings.map((setting) => ({
          id: setting.id,
          name: setting.name,
          description: setting.description,
          worldTime: setting.worldTime,
          scale: setting.scale,
          worldType: setting.worldType,
          novelty: setting.novelty,
        })),
        skipDuplicates: true,
      });
      break;
  }
};

export const seedCatalogsFromFallback = async (): Promise<void> => {
  const fallback = loadFallbackCatalogs();

  await seedCatalog('genres', fallback);
  await seedCatalog('plotPoints', fallback);
  await seedCatalog('worldSettings', fallback);
};

export const ensureCatalogsSeeded = async (): Promise<void> => {
  const fallback = loadFallbackCatalogs();

  const catalogs: CatalogType[] = ['genres', 'plotPoints', 'worldSettings'];

  for (const catalog of catalogs) {
    if (await shouldSeedCatalog(catalog)) {
      await seedCatalog(catalog, fallback);
    }
  }
};

const mapGenre = (value: { id: string; name: string; description: string }): Genre => ({
  id: value.id,
  name: value.name,
  description: value.description,
});

const mapPlotPoint = (value: {
  id: string;
  plotPoint: string;
  premise: string;
  conflict: string;
  novelty: string;
}): PlotPoint => ({
  id: value.id,
  plotPoint: value.plotPoint,
  premise: value.premise,
  conflict: value.conflict,
  novelty: NoveltySchema.parse(value.novelty),
});

const mapWorldSetting = (value: {
  id: string;
  name: string;
  description: string;
  worldTime: string;
  scale: string;
  worldType: string;
  novelty: string;
}): WorldSetting => ({
  id: value.id,
  name: value.name,
  description: value.description,
  worldTime: value.worldTime,
  scale: value.scale,
  worldType: value.worldType,
  novelty: NoveltySchema.parse(value.novelty),
});

export const listGenres = async (): Promise<Genre[]> => {
  const records = await prisma.genrePreset.findMany({ orderBy: { name: 'asc' } });
  return records.map(mapGenre);
};

export const listPlotPoints = async (): Promise<PlotPoint[]> => {
  const records = await prisma.plotPointPreset.findMany({ orderBy: { plotPoint: 'asc' } });
  return records.map(mapPlotPoint);
};

export const listWorldSettings = async (): Promise<WorldSetting[]> => {
  const records = await prisma.worldSettingPreset.findMany({ orderBy: { name: 'asc' } });
  return records.map(mapWorldSetting);
};

export const findGenreById = async (id: string): Promise<Genre | undefined> => {
  const record = await prisma.genrePreset.findUnique({ where: { id } });
  return record ? mapGenre(record) : undefined;
};

export const findPlotPointById = async (id: string): Promise<PlotPoint | undefined> => {
  const record = await prisma.plotPointPreset.findUnique({ where: { id } });
  return record ? mapPlotPoint(record) : undefined;
};

export const findWorldSettingById = async (id: string): Promise<WorldSetting | undefined> => {
  const record = await prisma.worldSettingPreset.findUnique({ where: { id } });
  return record ? mapWorldSetting(record) : undefined;
};

export const getPresetCatalogs = async (): Promise<{
  genres: Genre[];
  plotPoints: PlotPoint[];
  settings: WorldSetting[];
}> => {
  const [genres, plotPoints, settings] = await Promise.all([
    listGenres(),
    listPlotPoints(),
    listWorldSettings(),
  ]);

  return { genres, plotPoints, settings };
};
