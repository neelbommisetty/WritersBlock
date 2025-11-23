import type { Prisma } from '@prisma/client';
import type {
  GenerateStorySparkResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-spark-generator';

import { prisma } from '../db/client.js';
import {
  findGenreById,
  findPlotPointById,
  findWorldSettingById,
} from '../catalog/service.js';
import type {
  StorySparkHistoryEntry,
  StorySparkHistoryFilterOptions,
  StorySparkHistoryUpdatePayload,
} from './types.js';

export type StorySparkHistoryRecord = Prisma.StorySparkHistoryGetPayload<{
  include: { components: true };
}>;

interface StorySparkReferenceResolver {
  getGenre: (id: string) => Promise<Genre | undefined>;
  getPlotPoint: (id: string) => Promise<PlotPoint | undefined>;
  getWorldSetting: (id: string) => Promise<WorldSetting | undefined>;
}

const createReferenceResolver = (): StorySparkReferenceResolver => {
  const genreCache = new Map<string, Promise<Genre | undefined>>();
  const plotPointCache = new Map<string, Promise<PlotPoint | undefined>>();
  const worldSettingCache = new Map<string, Promise<WorldSetting | undefined>>();

  return {
    getGenre: (id: string) => {
      if (!genreCache.has(id)) {
        genreCache.set(id, findGenreById(id));
      }
      return genreCache.get(id)!;
    },
    getPlotPoint: (id: string) => {
      if (!plotPointCache.has(id)) {
        plotPointCache.set(id, findPlotPointById(id));
      }
      return plotPointCache.get(id)!;
    },
    getWorldSetting: (id: string) => {
      if (!worldSettingCache.has(id)) {
        worldSettingCache.set(id, findWorldSettingById(id));
      }
      return worldSettingCache.get(id)!;
    },
  };
};

const createWhereClause = (
  userId: string,
  filters: StorySparkHistoryFilterOptions | undefined,
): Prisma.StorySparkHistoryWhereInput => {
  const where: Prisma.StorySparkHistoryWhereInput = {
    clerkUserId: userId,
  };

  if (filters?.favorite !== undefined) {
    where.isFavorite = filters.favorite;
  }

  if (filters?.genreId) {
    where.genreId = filters.genreId;
  }

  if (filters?.plotPointId) {
    where.plotPointId = filters.plotPointId;
  }

  if (filters?.worldSettingId) {
    where.worldSettingId = filters.worldSettingId;
  }

  return where;
};

const buildGenreSummary = (
  record: StorySparkHistoryRecord,
  genre: Genre | undefined,
): StorySparkHistoryEntry['genre'] => {
  const fallback = record.components.find((component) => component.catalog === 'GENRE');
  return {
    id: record.genreId,
    name: genre?.name ?? fallback?.name ?? record.genreId,
    description: genre?.description ?? fallback?.description ?? null,
  };
};

const buildPlotPointSummary = (
  record: StorySparkHistoryRecord,
  plotPoint: PlotPoint | undefined,
): StorySparkHistoryEntry['plotPoint'] => {
  const fallback = record.components.find((component) => component.catalog === 'PLOT_POINT');
  return {
    id: record.plotPointId,
    name: plotPoint?.plotPoint ?? fallback?.name ?? record.plotPointId,
    premise: plotPoint?.premise ?? null,
    conflict: plotPoint?.conflict ?? null,
    novelty: plotPoint?.novelty ?? null,
    description: fallback?.description ?? null,
  };
};

const buildWorldSettingSummary = (
  record: StorySparkHistoryRecord,
  worldSetting: WorldSetting | undefined,
): StorySparkHistoryEntry['worldSetting'] => {
  const fallback = record.components.find((component) => component.catalog === 'WORLD_SETTING');
  return {
    id: record.worldSettingId,
    name: worldSetting?.name ?? fallback?.name ?? record.worldSettingId,
    description: worldSetting?.description ?? fallback?.description ?? null,
    worldTime: worldSetting?.worldTime ?? null,
    scale: worldSetting?.scale ?? null,
    worldType: worldSetting?.worldType ?? null,
  };
};

const mapStorySparkHistoryRecord = async (
  record: StorySparkHistoryRecord,
  context: {
    readonly genre?: Genre;
    readonly plotPoint?: PlotPoint;
    readonly worldSetting?: WorldSetting;
    readonly resolver?: StorySparkReferenceResolver;
  } = {},
): Promise<StorySparkHistoryEntry> => {
  const { genre, plotPoint, worldSetting, resolver } = context;

  const resolvedGenre =
    genre ?? (resolver ? await resolver.getGenre(record.genreId) : await findGenreById(record.genreId));
  const resolvedPlotPoint =
    plotPoint ??
    (resolver ? await resolver.getPlotPoint(record.plotPointId) : await findPlotPointById(record.plotPointId));
  const resolvedWorldSetting =
    worldSetting ??
    (resolver
      ? await resolver.getWorldSetting(record.worldSettingId)
      : await findWorldSettingById(record.worldSettingId));

  return {
    id: record.id,
    isFavorite: record.isFavorite,
    includeHint: record.includeHint,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    storySpark: {
      title: record.sparkTitle ?? null,
      body: record.sparkBody ?? null,
      hint: record.sparkHint ?? null,
    },
    genre: buildGenreSummary(record, resolvedGenre),
    plotPoint: buildPlotPointSummary(record, resolvedPlotPoint),
    worldSetting: buildWorldSettingSummary(record, resolvedWorldSetting),
  };
};

export interface CreateStorySparkHistoryInput {
  readonly userId: string;
  readonly genre: Genre;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly storySpark: GenerateStorySparkResult;
  readonly includeHint: boolean;
}

export const createStorySparkHistory = async (
  input: CreateStorySparkHistoryInput,
): Promise<StorySparkHistoryEntry> => {
  const record = await prisma.storySparkHistory.create({
    data: {
      clerkUserId: input.userId,
      includeHint: input.includeHint,
      genreId: input.genre.id,
      plotPointId: input.plotPoint.id,
      worldSettingId: input.worldSetting.id,
      sparkTitle: input.storySpark.title,
      sparkBody: input.storySpark.spark,
      sparkHint: input.storySpark.hint,
      components: {
        createMany: {
          data: [
            {
              catalog: 'GENRE',
              catalogEntryId: input.genre.id,
              name: input.genre.name,
              description: input.genre.description,
            },
            {
              catalog: 'PLOT_POINT',
              catalogEntryId: input.plotPoint.id,
              name: input.plotPoint.plotPoint,
              description: input.plotPoint.premise,
            },
            {
              catalog: 'WORLD_SETTING',
              catalogEntryId: input.worldSetting.id,
              name: input.worldSetting.name,
              description: input.worldSetting.description,
            },
          ],
        },
      },
    },
    include: { components: true },
  });

  return mapStorySparkHistoryRecord(record, {
    genre: input.genre,
    plotPoint: input.plotPoint,
    worldSetting: input.worldSetting,
  });
};

export const listStorySparkHistory = async ({
  userId,
  filters,
  limit,
  offset,
}: {
  readonly userId: string;
  readonly filters?: StorySparkHistoryFilterOptions;
  readonly limit?: number;
  readonly offset?: number;
}): Promise<StorySparkHistoryEntry[]> => {
  const resolver = createReferenceResolver();
  const where = createWhereClause(userId, filters);

  const records = await prisma.storySparkHistory.findMany({
    where,
    include: { components: true },
    orderBy: { updatedAt: 'desc' },
    ...(limit !== undefined ? { take: limit } : {}),
    ...(offset !== undefined ? { skip: offset } : {}),
  });

  // Check for active sessions for each spark
  const sparkIds = records.map((record) => record.id);
  const activeSessions = await prisma.writingSession.findMany({
    where: {
      clerkUserId: userId,
      storySparkHistoryId: { in: sparkIds },
      status: 'IN_PROGRESS',
    },
    select: {
      storySparkHistoryId: true,
    },
    distinct: ['storySparkHistoryId'],
  });

  const activeSessionIds = new Set(
    activeSessions.map((session) => session.storySparkHistoryId).filter((id): id is string => id !== null),
  );

  return Promise.all(
    records.map(async (record) => {
      const entry = await mapStorySparkHistoryRecord(record, { resolver });
      return {
        ...entry,
        hasActiveSession: activeSessionIds.has(record.id),
      };
    }),
  );
};

export const countStorySparkHistory = async ({
  userId,
  filters,
}: {
  readonly userId: string;
  readonly filters?: StorySparkHistoryFilterOptions;
}): Promise<number> => {
  return prisma.storySparkHistory.count({
    where: createWhereClause(userId, filters),
  });
};

export const findStorySparkHistoryForUser = async ({
  userId,
  storySparkHistoryId,
}: {
  readonly userId: string;
  readonly storySparkHistoryId: string;
}): Promise<StorySparkHistoryEntry | undefined> => {
  const record = await prisma.storySparkHistory.findFirst({
    where: {
      id: storySparkHistoryId,
      clerkUserId: userId,
    },
    include: { components: true },
  });

  if (!record) {
    return undefined;
  }

  return mapStorySparkHistoryRecord(record);
};

export const updateStorySparkHistory = async ({
  userId,
  storySparkHistoryId,
  updates,
}: {
  readonly userId: string;
  readonly storySparkHistoryId: string;
  readonly updates: StorySparkHistoryUpdatePayload;
}): Promise<StorySparkHistoryEntry | undefined> => {
  const data: Prisma.StorySparkHistoryUpdateInput = {};

  if (updates.isFavorite !== undefined) {
    data.isFavorite = updates.isFavorite;
  }

  if (Object.keys(data).length === 0) {
    return findStorySparkHistoryForUser({ userId, storySparkHistoryId });
  }

  const updated = await prisma.storySparkHistory.updateMany({
    where: {
      id: storySparkHistoryId,
      clerkUserId: userId,
    },
    data,
  });

  if (updated.count === 0) {
    return undefined;
  }

  return findStorySparkHistoryForUser({ userId, storySparkHistoryId });
};
