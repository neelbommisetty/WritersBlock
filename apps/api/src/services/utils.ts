import type { Context } from 'hono';
import type { Genre, PlotPoint, WorldSetting } from '@writers-block/story-spark-generator';
import type {
  StorySparkHistoryEntry,
  StorySparkHistoryFilterOptions,
} from '../storySparkHistory/types.js';
import type { PromptContext } from '../storyEvaluation/service.js';

const structuredCloneFn: (<T>(value: T) => T) | undefined = (
  globalThis as { structuredClone?: <T>(value: T) => T }
).structuredClone;

export const cloneValue = <T>(value: T): T => {
  if (structuredCloneFn) {
    return structuredCloneFn(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
};

export const resolveDistinctId = (c: Context): string | undefined => {
  const candidateContextKeys = ['userId', 'authUserId'];
  for (const key of candidateContextKeys) {
    const value: unknown = c.get(key);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  const candidateHeaders = ['x-user-id', 'x-clerk-user-id', 'x-distinct-id'];
  for (const header of candidateHeaders) {
    const value: unknown = c.req.header(header);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return undefined;
};

export const resolveGenreLabel = (genre: Genre): string => genre.name ?? genre.id;

export const buildStorySparkGenre = (genre: Genre) => ({
  id: genre.id,
  name: resolveGenreLabel(genre),
  description: genre.description,
});

export const buildResponseGenre = (genre: Genre) => ({
  id: genre.id,
  name: resolveGenreLabel(genre),
  description: genre.description,
});

export const pickRandom = <T>(items: readonly T[], label: string): T => {
  if (items.length === 0) {
    throw new Error(`No ${label} available to sample.`);
  }

  const index = Math.floor(Math.random() * items.length);
  return items[index];
};

export const buildStorySparkPayload = (
  genre: Genre,
  plotPoint: PlotPoint,
  setting: WorldSetting,
  includeHint: boolean | undefined,
) => ({
  genre: buildStorySparkGenre(genre),
  plotPoint: cloneValue(plotPoint),
  setting: cloneValue(setting),
  ...(typeof includeHint === 'boolean' ? { includeHint } : {}),
});

export const buildStorySparkContext = (history: StorySparkHistoryEntry): PromptContext => ({
  storySparkHistoryId: history.id,
  genre: history.genre,
  plotPoint: history.plotPoint,
  worldSetting: history.worldSetting,
});

export const formatErrorResponse = (code: string, message: string) => ({
  error: { code, message },
});

export const parseOptionalBoolean = (
  value: string | null,
  label: string,
): { success: true; value: boolean | undefined } | { success: false; message: string } => {
  if (value === null) {
    return { success: true, value: undefined };
  }

  const normalised = value.trim().toLowerCase();

  if (['true', '1', 'yes', 'y'].includes(normalised)) {
    return { success: true, value: true };
  }

  if (['false', '0', 'no', 'n'].includes(normalised)) {
    return { success: true, value: false };
  }

  return {
    success: false,
    message: `${label} must be a boolean (true/false).`,
  };
};

export const parseHistoryQuery = (
  url: URL,
):
  | { success: true; filters: StorySparkHistoryFilterOptions }
  | { success: false; message: string } => {
  const favoriteParam = parseOptionalBoolean(url.searchParams.get('favorite'), 'favorite');
  if (!favoriteParam.success) {
    return favoriteParam;
  }

  const genreId = url.searchParams.get('genreId');
  const plotPointId = url.searchParams.get('plotPointId');
  const worldSettingId = url.searchParams.get('worldSettingId');

  const trimmedGenreId = genreId?.trim();
  const trimmedPlotPointId = plotPointId?.trim();
  const trimmedWorldSettingId = worldSettingId?.trim();

  const filters: StorySparkHistoryFilterOptions = {
    ...(favoriteParam.value !== undefined ? { favorite: favoriteParam.value } : {}),
    ...(trimmedGenreId ? { genreId: trimmedGenreId } : {}),
    ...(trimmedPlotPointId ? { plotPointId: trimmedPlotPointId } : {}),
    ...(trimmedWorldSettingId ? { worldSettingId: trimmedWorldSettingId } : {}),
  };

  return { success: true, filters };
};

