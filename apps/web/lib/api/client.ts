import type {
  GenerateStorySparkResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-spark-generator';
import type {
  StorySparkHistoryEntry,
  StorySparkHistoryListResponse,
  StorySparkHistoryUpdatePayload,
} from '@writers-block/api/src/storySparkHistory/types';
import type { StorySparkRequestBody } from '@writers-block/api/src/storySpark/contract';

const API_PREFIX = '/api';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

const parseResponse = async (response: Response) => {
  const text = await response.text();

  if (text.length === 0) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    console.warn('Failed to parse response body as JSON', { error });
    return text;
  }
};

const request = async <T>(path: string, init?: RequestInit) => {
  const response = await fetch(path, {
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const body = await parseResponse(response);

  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body
        ? String((body as { error?: { message?: string } }).error?.message ?? 'Request failed')
        : `Request failed with status ${response.status}`;

    throw new ApiError(message, response.status, body);
  }

  return body as T;
};

export type StorySparkGenreSummary = Genre;

type GenresResponse = {
  readonly genres: readonly Genre[];
};

type PlotPointsResponse = {
  readonly plotPoints: readonly PlotPoint[];
};

type WorldSettingsResponse = {
  readonly worldSettings: readonly WorldSetting[];
};

type StorySparkResponse = {
  readonly storySpark: GenerateStorySparkResult;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: StorySparkHistoryEntry;
};

type RandomStorySparkResponse = StorySparkResponse;

export interface StorySparkHistoryQueryOptions {
  readonly favorite?: boolean;
  readonly genreId?: string;
  readonly plotPointId?: string;
  readonly worldSettingId?: string;
  readonly limit?: number;
  readonly offset?: number;
}

const buildUrl = (path: string) => `${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`;

export const getGenres = async () => {
  const data = await request<GenresResponse>(buildUrl('/genres'));
  return data.genres;
};

export const getPlotPoints = async () => {
  const data = await request<PlotPointsResponse>(buildUrl('/plot-points'));
  return data.plotPoints;
};

export const getWorldSettings = async () => {
  const data = await request<WorldSettingsResponse>(buildUrl('/world-settings'));
  return data.worldSettings;
};

export const createStorySpark = async (payload: StorySparkRequestBody) => {
  const data = await request<StorySparkResponse>(buildUrl('/story-sparks'), {
    method: 'POST',
    body: JSON.stringify(payload satisfies StorySparkRequestBody),
  });

  return data;
};

export const getRandomStorySpark = async () => {
  const data = await request<RandomStorySparkResponse>(buildUrl('/story-sparks/random'));
  return data;
};

const buildHistoryQuery = (options: StorySparkHistoryQueryOptions | undefined) => {
  const params = new URLSearchParams();

  if (typeof options?.favorite === 'boolean') {
    params.set('favorite', String(options.favorite));
  }

  if (options?.genreId) {
    params.set('genreId', options.genreId);
  }

  if (options?.plotPointId) {
    params.set('plotPointId', options.plotPointId);
  }

  if (options?.worldSettingId) {
    params.set('worldSettingId', options.worldSettingId);
  }

  if (options?.limit !== undefined) {
    params.set('limit', String(options.limit));
  }

  if (options?.offset !== undefined) {
    params.set('offset', String(options.offset));
  }

  const query = params.toString();
  return query.length > 0 ? `?${query}` : '';
};

export const getStorySparkHistory = async (
  options?: StorySparkHistoryQueryOptions,
): Promise<StorySparkHistoryListResponse> => {
  const query = buildHistoryQuery(options);
  const path = buildUrl(`/story-sparks${query}`);
  return request<StorySparkHistoryListResponse>(path);
};

export const updateStorySparkHistory = async (
  historyId: string,
  updates: StorySparkHistoryUpdatePayload,
) => {
  const path = buildUrl(`/story-sparks/${encodeURIComponent(historyId)}`);
  const data = await request<{ readonly storySpark: StorySparkHistoryEntry }>(path, {
    method: 'PATCH',
    body: JSON.stringify(updates satisfies StorySparkHistoryUpdatePayload),
  });

  return data.storySpark;
};

export type {
  StorySparkHistoryEntry,
  StorySparkHistoryListResponse,
  StorySparkHistoryUpdatePayload,
} from '@writers-block/api/src/storySparkHistory/types';
