import { PromptStatus, type Prisma } from '@prisma/client';
import type {
  GeneratePromptResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-prompt-generator';

import { prisma } from '../db/client.js';
import {
  findGenreById,
  findPlotPointById,
  findWorldSettingById,
} from '../catalog/service.js';
import type {
  PromptHistoryEntry,
  PromptHistoryFilterOptions,
  PromptHistoryGroups,
  PromptHistoryGroupKey,
  PromptHistoryUpdatePayload,
  PromptStatusValue,
} from './types.js';

export type PromptHistoryRecord = Prisma.PromptHistoryGetPayload<{
  include: { components: true };
}>;

type PromptHistoryFiltersInternal = {
  readonly statuses?: readonly PromptStatus[];
  readonly isFavorite?: boolean;
  readonly genreId?: string;
  readonly plotPointId?: string;
  readonly worldSettingId?: string;
};

interface PromptReferenceResolver {
  getGenre: (id: string) => Promise<Genre | undefined>;
  getPlotPoint: (id: string) => Promise<PlotPoint | undefined>;
  getWorldSetting: (id: string) => Promise<WorldSetting | undefined>;
}

const createPromptReferenceResolver = (): PromptReferenceResolver => {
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

const toStatusValue = (value: PromptStatus): PromptStatusValue => value;

const createWhereClause = (
  userId: string,
  filters: PromptHistoryFiltersInternal,
): Prisma.PromptHistoryWhereInput => {
  const where: Prisma.PromptHistoryWhereInput = {
    clerkUserId: userId,
  };

  if (filters.statuses && filters.statuses.length > 0) {
    where.status = { in: [...filters.statuses] };
  }

  if (filters.isFavorite !== undefined) {
    where.isFavorite = filters.isFavorite;
  }

  if (filters.genreId) {
    where.genreId = filters.genreId;
  }

  if (filters.plotPointId) {
    where.plotPointId = filters.plotPointId;
  }

  if (filters.worldSettingId) {
    where.worldSettingId = filters.worldSettingId;
  }

  return where;
};

const buildGenreSummary = (
  record: PromptHistoryRecord,
  genre: Genre | undefined,
): PromptHistoryEntry['genre'] => {
  const fallback = record.components.find((component) => component.catalog === 'GENRE');
  return {
    id: record.genreId,
    name: genre?.name ?? fallback?.name ?? record.genreId,
    description: genre?.description ?? fallback?.description ?? null,
  };
};

const buildPlotPointSummary = (
  record: PromptHistoryRecord,
  plotPoint: PlotPoint | undefined,
): PromptHistoryEntry['plotPoint'] => {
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
  record: PromptHistoryRecord,
  worldSetting: WorldSetting | undefined,
): PromptHistoryEntry['worldSetting'] => {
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

const mapPromptHistoryRecord = async (
  record: PromptHistoryRecord,
  context: {
    readonly genre?: Genre;
    readonly plotPoint?: PlotPoint;
    readonly worldSetting?: WorldSetting;
    readonly resolver?: PromptReferenceResolver;
  } = {},
): Promise<PromptHistoryEntry> => {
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
    status: toStatusValue(record.status),
    isFavorite: record.isFavorite,
    includeHint: record.includeHint,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    prompt: {
      title: record.promptTitle ?? null,
      body: record.promptBody ?? null,
      hint: record.promptHint ?? null,
    },
    genre: buildGenreSummary(record, resolvedGenre),
    plotPoint: buildPlotPointSummary(record, resolvedPlotPoint),
    worldSetting: buildWorldSettingSummary(record, resolvedWorldSetting),
  };
};

export interface CreatePromptHistoryInput {
  readonly userId: string;
  readonly genre: Genre;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly prompt: GeneratePromptResult;
  readonly includeHint: boolean;
}

export const createPromptHistory = async (
  input: CreatePromptHistoryInput,
): Promise<PromptHistoryEntry> => {
  const record = await prisma.promptHistory.create({
    data: {
      clerkUserId: input.userId,
      includeHint: input.includeHint,
      genreId: input.genre.id,
      plotPointId: input.plotPoint.id,
      worldSettingId: input.worldSetting.id,
      promptTitle: input.prompt.title ?? null,
      promptBody: input.prompt.prompt ?? null,
      promptHint: input.prompt.hint ?? null,
      components: {
        create: [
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
            description: [input.plotPoint.premise, input.plotPoint.conflict].filter(Boolean).join('\n\n'),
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
    include: { components: true },
  });

  return mapPromptHistoryRecord(record, {
    genre: input.genre,
    plotPoint: input.plotPoint,
    worldSetting: input.worldSetting,
  });
};

const normalizeFilters = (
  filters: PromptHistoryFilterOptions | undefined,
): PromptHistoryFiltersInternal => {
  if (!filters) {
    return {};
  }

  const statuses =
    filters.statuses && filters.statuses.length > 0
      ? (filters.statuses.map((status) => status as PromptStatus) as readonly PromptStatus[])
      : undefined;

  return {
    statuses,
    isFavorite: filters.favorite,
    genreId: filters.genreId,
    plotPointId: filters.plotPointId,
    worldSettingId: filters.worldSettingId,
  };
};

export const listPromptHistory = async ({
  userId,
  filters,
}: {
  readonly userId: string;
  readonly filters?: PromptHistoryFilterOptions;
}): Promise<PromptHistoryEntry[]> => {
  const where = createWhereClause(userId, normalizeFilters(filters));

  const records = await prisma.promptHistory.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }],
    include: { components: true },
  });

  const resolver = createPromptReferenceResolver();

  return Promise.all(
    records.map((record) =>
      mapPromptHistoryRecord(record, {
        resolver,
      }),
    ),
  );
};

export const findPromptHistoryForUser = async ({
  userId,
  historyId,
}: {
  readonly userId: string;
  readonly historyId: string;
}): Promise<PromptHistoryEntry | undefined> => {
  const record = await prisma.promptHistory.findFirst({
    where: {
      id: historyId,
      clerkUserId: userId,
    },
    include: { components: true },
  });

  if (!record) {
    return undefined;
  }

  return mapPromptHistoryRecord(record);
};

export const groupPromptHistory = (entries: readonly PromptHistoryEntry[]): PromptHistoryGroups => {
  const groups: PromptHistoryGroups = {
    backlog: [],
    inProgress: [],
    completed: [],
    archived: [],
  };

  for (const entry of entries) {
    switch (entry.status) {
      case 'BACKLOG':
        groups.backlog.push(entry);
        break;
      case 'IN_PROGRESS':
        groups.inProgress.push(entry);
        break;
      case 'COMPLETED':
        groups.completed.push(entry);
        break;
      case 'ARCHIVED':
        groups.archived.push(entry);
        break;
      default: {
        const exhaustive: never = entry.status;
        throw new Error(`Unsupported prompt status ${exhaustive}`);
      }
    }
  }

  return groups;
};

export const updatePromptHistory = async ({
  userId,
  historyId,
  updates,
}: {
  readonly userId: string;
  readonly historyId: string;
  readonly updates: PromptHistoryUpdatePayload;
}): Promise<PromptHistoryEntry | undefined> => {
  const data: Prisma.PromptHistoryUpdateInput = {};

  if (updates.status) {
    data.status = updates.status as PromptStatus;
  }

  if (updates.isFavorite !== undefined) {
    data.isFavorite = updates.isFavorite;
  }

  if (Object.keys(data).length === 0) {
    return undefined;
  }

  const updateResult = await prisma.promptHistory.updateMany({
    where: {
      id: historyId,
      clerkUserId: userId,
    },
    data,
  });

  if (updateResult.count === 0) {
    return undefined;
  }

  const record = await prisma.promptHistory.findFirst({
    where: {
      id: historyId,
      clerkUserId: userId,
    },
    include: { components: true },
  });

  if (!record) {
    return undefined;
  }

  const resolver = createPromptReferenceResolver();

  return mapPromptHistoryRecord(record, {
    resolver,
  });
};

export const isPromptStatusGroupKey = (
  value: string | undefined,
): value is PromptHistoryGroupKey => value === 'favorites' || value === 'backlog' || value === 'inProgress' || value === 'completed' || value === 'archived';
