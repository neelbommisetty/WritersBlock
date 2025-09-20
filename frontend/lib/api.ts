import type {
  EvaluationResponse,
  ExploreStoriesResponse,
  PromptComponent,
  PromptResponse,
  ReviewAggregateResponse,
  ReviewRead,
  StoryRead,
  TokenResponse,
  TrendingStoriesResponse,
  UserRead,
  UserStats
} from "@/lib/types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

type RequestOptions = {
  method?: string;
  token?: string | null;
  body?: unknown;
  headers?: Record<string, string>;
  searchParams?: Record<string, string | number | boolean | undefined>;
};

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", token, body, headers, searchParams } = options;

  const url = new URL(path, API_BASE_URL);
  if (searchParams) {
    Object.entries(searchParams).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    });
  }

  const requestHeaders: HeadersInit = {
    ...(headers ?? {})
  };

  if (token) {
    requestHeaders["X-Auth-Token"] = token;
  }

  let bodyPayload: BodyInit | undefined;
  if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    bodyPayload = JSON.stringify(body);
  }

  const response = await fetch(url.toString(), {
    method,
    headers: requestHeaders,
    body: bodyPayload,
    cache: "no-store"
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed with status ${response.status}`);
  }

  if (response.status === 204) {
    return null as T;
  }

  const contentType = response.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    return (await response.json()) as T;
  }

  return (await response.text()) as T;
}

export async function exchangeSupabaseToken(accessToken: string, language?: string): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/supabase", {
    method: "POST",
    body: {
      access_token: accessToken,
      language
    }
  });
}

export async function fetchCurrentUser(token: string): Promise<UserRead> {
  return apiRequest<UserRead>("/auth/me", { token });
}

export async function fetchPromptComponents(
  token: string,
  language: string,
  component: PromptComponent["component_type"]
): Promise<PromptComponent[]> {
  return apiRequest<PromptComponent[]>(`/prompts/components/${component}`, {
    token,
    searchParams: { language }
  });
}

export async function generatePrompt(
  token: string,
  payload: {
    language: string;
    genre_key?: string | null;
    central_plot_key?: string | null;
    setting_key?: string | null;
  }
): Promise<PromptResponse> {
  return apiRequest<PromptResponse>("/prompts/generate", {
    method: "POST",
    token,
    body: payload
  });
}

export async function listStories(token: string): Promise<StoryRead[]> {
  return apiRequest<StoryRead[]>("/stories", {
    token,
    searchParams: { mine: true, include_private: true }
  });
}

export async function fetchExploreStories(
  token: string,
  options: { genre?: string | null; sort?: string; limit?: number; include_nsfw?: boolean } = {}
): Promise<ExploreStoriesResponse> {
  const searchParams: Record<string, string | number | boolean | undefined> = {};
  if (options.genre) {
    searchParams.genre = options.genre;
  }
  if (options.sort) {
    searchParams.sort = options.sort;
  }
  if (options.limit) {
    searchParams.limit = options.limit;
  }
  if (options.include_nsfw !== undefined) {
    searchParams.include_nsfw = options.include_nsfw;
  }

  return apiRequest<ExploreStoriesResponse>("/stories/explore", {
    token,
    searchParams
  });
}

export async function createStory(
  token: string,
  payload: {
    prompt_id?: number | null;
    title: string;
    content: string;
    language: string;
    is_public: boolean;
  }
): Promise<StoryRead> {
  return apiRequest<StoryRead>("/stories", { method: "POST", token, body: payload });
}

export async function updateStory(
  token: string,
  storyId: number,
  payload: {
    title?: string;
    content?: string;
    is_public?: boolean;
  }
): Promise<StoryRead> {
  return apiRequest<StoryRead>(`/stories/${storyId}`, { method: "PATCH", token, body: payload });
}

export async function autosaveStory(
  token: string,
  storyId: number,
  content: string
): Promise<{ id: number; created_at: string }> {
  return apiRequest<{ id: number; created_at: string }>(`/stories/${storyId}/autosave`, {
    method: "POST",
    token,
    body: { content }
  });
}

export async function evaluateStory(token: string, storyId: number): Promise<EvaluationResponse> {
  return apiRequest<EvaluationResponse>(`/stories/${storyId}/evaluate`, {
    method: "POST",
    token
  });
}

export async function fetchStory(token: string, storyId: number): Promise<StoryRead> {
  return apiRequest<StoryRead>(`/stories/${storyId}`, { token });
}

export async function fetchReviews(token: string, storyId: number): Promise<ReviewRead[]> {
  return apiRequest<ReviewRead[]>(`/stories/${storyId}/reviews`, { token });
}

export async function recordStoryView(token: string, storyId: number): Promise<void> {
  await apiRequest<void>(`/stories/${storyId}/view`, { method: "POST", token });
}

export async function fetchTrendingStories(
  token: string,
  options: { limit?: number; include_nsfw?: boolean } = {}
): Promise<TrendingStoriesResponse> {
  const searchParams: Record<string, string | number | boolean | undefined> = {};
  if (options.limit !== undefined) {
    searchParams.limit = options.limit;
  }
  if (options.include_nsfw !== undefined) {
    searchParams.include_nsfw = options.include_nsfw;
  }
  return apiRequest<TrendingStoriesResponse>("/stories/trending", {
    token,
    searchParams
  });
}

export async function submitReview(
  token: string,
  storyId: number,
  payload: {
    rating: number;
    comment: string;
    read_duration_seconds: number;
    language: string;
  }
): Promise<ReviewAggregateResponse> {
  return apiRequest<ReviewAggregateResponse>(`/reviews/story/${storyId}`, {
    method: "POST",
    token,
    body: payload
  });
}

export async function reportReview(
  token: string,
  reviewId: number,
  isFlagged: boolean
): Promise<ReviewRead> {
  return apiRequest<ReviewRead>(`/reviews/${reviewId}/report`, {
    method: "POST",
    token,
    body: { is_flagged: isFlagged }
  });
}

export async function fetchStats(token: string): Promise<UserStats> {
  return apiRequest<UserStats>("/stats/me", { token });
}

export async function updateUserSettings(
  token: string,
  payload: { allow_nsfw?: boolean }
): Promise<UserRead> {
  return apiRequest<UserRead>("/auth/me/settings", {
    method: "PATCH",
    token,
    body: payload
  });
}
