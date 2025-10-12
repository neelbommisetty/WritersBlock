import type {
  GeneratePromptResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-prompt-generator';
import type { PromptRequestBody } from '@writers-block/api/src/server';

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

export type PromptGenreSummary = {
  readonly id?: string;
  readonly name: string;
  readonly description?: string;
  readonly voiceHints?: readonly string[];
  readonly motifs?: readonly string[];
  readonly subgenre: {
    readonly id: string;
    readonly name: string;
    readonly description?: string;
  };
};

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
};

type RandomPromptResponse = PromptResponse;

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
