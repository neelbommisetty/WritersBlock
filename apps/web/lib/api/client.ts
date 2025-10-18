import type {
  GeneratePromptResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-prompt-generator';
import { PROMPT_STATUS_VALUES, type PromptHistoryEntry, type PromptHistoryGroupedResponse, type PromptHistoryGroups, type PromptHistoryListResponse, type PromptHistoryUpdatePayload, type PromptStatusValue } from '@writers-block/api/src/history/types';
import type { PromptRequestBody } from '@writers-block/api/src/prompt/contract';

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

export type PromptGenreSummary = Genre;

type GenresResponse = {
  readonly genres: readonly Genre[];
};

type PlotPointsResponse = {
  readonly plotPoints: readonly PlotPoint[];
};

type WorldSettingsResponse = {
  readonly worldSettings: readonly WorldSetting[];
};

type PromptResponse = {
  readonly prompt: GeneratePromptResult;
  readonly genre: PromptGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: PromptHistoryEntry;
};

type RandomPromptResponse = PromptResponse;

export type PromptHistoryViewMode = 'list' | 'grouped';

export interface PromptHistoryQueryOptions {
  readonly statuses?: readonly PromptStatusValue[];
  readonly favorite?: boolean;
  readonly genreId?: string;
  readonly plotPointId?: string;
  readonly worldSettingId?: string;
  readonly view?: PromptHistoryViewMode;
}

export type PromptHistoryResult =
  | {
      readonly kind: 'list';
      readonly prompts: PromptHistoryEntry[];
      readonly total: number;
    }
  | {
      readonly kind: 'grouped';
      readonly groups: PromptHistoryGroups;
      readonly total: number;
    };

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

export const createPrompt = async (payload: PromptRequestBody) => {
  const data = await request<PromptResponse>(buildUrl('/prompt'), {
    method: 'POST',
    body: JSON.stringify(payload satisfies PromptRequestBody),
  });

  return data;
};

export const getRandomPrompt = async () => {
  const data = await request<RandomPromptResponse>(buildUrl('/prompt/random'));
  return data;
};

const buildHistoryQuery = (options: PromptHistoryQueryOptions | undefined) => {
  const params = new URLSearchParams();

  options?.statuses?.forEach((status) => {
    params.append('status', status);
  });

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

  if (options?.view === 'grouped') {
    params.set('group', 'collection');
  }

  const query = params.toString();
  return query.length > 0 ? `?${query}` : '';
};

export const getPromptHistory = async (
  options?: PromptHistoryQueryOptions,
): Promise<PromptHistoryResult> => {
  const query = buildHistoryQuery(options);
  const path = buildUrl(`/prompt/history${query}`);

  if (options?.view === 'grouped') {
    const data = await request<PromptHistoryGroupedResponse>(path);
    return {
      kind: 'grouped',
      groups: data.groups,
      total: data.total,
    };
  }

  const data = await request<PromptHistoryListResponse>(path);
  return {
    kind: 'list',
    prompts: data.prompts,
    total: data.total,
  };
};

export const updatePromptHistory = async (
  historyId: string,
  updates: PromptHistoryUpdatePayload,
) => {
  const path = buildUrl(`/prompt/history/${encodeURIComponent(historyId)}`);
  const data = await request<{ readonly prompt: PromptHistoryEntry }>(path, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });

  return data.prompt;
};

export type {
  PromptHistoryEntry,
  PromptHistoryGroupKey,
  PromptHistoryGroups,
  PromptStatusValue,
} from '@writers-block/api/src/history/types';
export { PROMPT_STATUS_VALUES };
