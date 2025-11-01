import type { StorySparkHistoryEntry } from '@writers-block/api/src/storySparkHistory/types';
import type { EvaluateWritingSessionPayload } from '@writers-block/api/src/sessions/contract';
import type {
  WritingSessionEvaluationResponse,
  WritingSessionResponse,
} from '@writers-block/api/src/sessions/types';

export const generateSessionId = (): string => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  return `${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
};

export const resolvePlotPointLabel = (plotPoint: StorySparkHistoryEntry['plotPoint']): string =>
  plotPoint.name ?? plotPoint.id;

export const resolveWorldLabel = (world: StorySparkHistoryEntry['worldSetting']): string =>
  world.name ?? world.id ?? 'Unknown setting';

export type SparkLoadResult = {
  readonly entry: StorySparkHistoryEntry | null;
  readonly error: string | null;
};

export const fetchSparkForHistory = async (historyId?: string): Promise<SparkLoadResult> => {
  if (!historyId) {
    console.info('[story-forge] No historyId provided; skipping spark fetch');
    return { entry: null, error: null };
  }

  if (typeof window === 'undefined') {
    return { entry: null, error: null };
  }

  const storageKey = `writersblock:story-forge:spark:${historyId}`;

  try {
    const cached = window.sessionStorage.getItem(storageKey);
    if (cached) {
      console.info('[story-forge] Hydrating spark from session storage', { historyId });
      return { entry: JSON.parse(cached) as StorySparkHistoryEntry, error: null };
    }
  } catch (storageError) {
    console.warn('[story-forge] Failed to parse cached spark', storageError);
  }

  console.info('[story-forge] Fetching spark via API', { historyId });

  const response = await fetch(`/api/story-sparks/history/${encodeURIComponent(historyId)}`, {
    credentials: 'include',
    cache: 'no-store',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? String(
            (payload as { error?: { message?: string } }).error?.message ??
              'Unable to load story spark.',
          )
        : `Unable to load story spark (${response.status})`;

    if (response.status === 404) {
      return { entry: null, error: message };
    }

    console.error('[story-forge] Spark fetch failed', {
      historyId,
      status: response.status,
      message,
    });
    throw new Error(message);
  }

  const entry =
    payload && typeof payload === 'object' && 'storySpark' in payload
      ? ((payload as { storySpark: StorySparkHistoryEntry }).storySpark ?? null)
      : null;

  if (entry) {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(entry));
    } catch (storageError) {
      console.warn('[story-forge] Failed to cache spark in session storage', storageError);
    }
  }

  return { entry, error: null };
};

export type SessionLoadResult = {
  readonly session: WritingSessionResponse | null;
  readonly error: string | null;
};

export const fetchSession = async (sessionId: string): Promise<SessionLoadResult> => {
  if (typeof window === 'undefined') {
    return { session: null, error: null };
  }

  console.info('[story-forge] Fetching session via API', { sessionId });

  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    credentials: 'include',
    cache: 'no-store',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? String(
            (payload as { error?: { message?: string } }).error?.message ??
              'Unable to load session.',
          )
        : `Unable to load session (${response.status})`;

    if (response.status === 404) {
      return { session: null, error: message };
    }

    console.error('[story-forge] Session fetch failed', {
      sessionId,
      status: response.status,
      message,
    });
    throw new Error(message);
  }

  const session =
    payload && typeof payload === 'object' && 'session' in payload
      ? ((payload as { session: WritingSessionResponse }).session ?? null)
      : null;

  return { session, error: null };
};

export interface EvaluateSessionOptions {
  readonly includePromptAdherence?: boolean;
}

export type EvaluateSessionResult = {
  readonly evaluation: WritingSessionEvaluationResponse;
  readonly session: WritingSessionResponse | null;
};

export const evaluateSession = async (
  sessionId: string,
  options?: EvaluateSessionOptions,
): Promise<EvaluateSessionResult> => {
  if (typeof window === 'undefined') {
    throw new Error('evaluateSession must be called in a browser environment.');
  }

  console.info('[story-forge] Requesting brain dump evaluation', {
    sessionId,
    includePromptAdherence: options?.includePromptAdherence,
  });

  const payload: EvaluateWritingSessionPayload =
    typeof options?.includePromptAdherence === 'boolean'
      ? { includePromptAdherence: options.includePromptAdherence }
      : {};

  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/evaluations`, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body
        ? String((body as { error?: { message?: string } }).error?.message ?? 'Evaluation failed.')
        : `Evaluation failed (${response.status})`;

    console.error('[story-forge] Evaluation request failed', {
      sessionId,
      status: response.status,
      message,
      payload: body,
    });
    throw Object.assign(new Error(message), {
      status: response.status,
      payload: body,
    });
  }

  if (!body || typeof body !== 'object' || !('evaluation' in body)) {
    console.error('[story-forge] Evaluation response missing evaluation payload', {
      sessionId,
      body,
    });
    throw new Error('Evaluation response missing evaluation payload.');
  }

  const evaluation = (body as { evaluation: WritingSessionEvaluationResponse }).evaluation;
  const session =
    'session' in body && body.session
      ? (body as { session: WritingSessionResponse }).session
      : null;

  return {
    evaluation,
    session: session ?? null,
  };
};

export const fetchLastSessionForStory = async (
  storySparkHistoryId: string,
): Promise<SessionLoadResult> => {
  if (typeof window === 'undefined') {
    return { session: null, error: null };
  }

  console.info('[story-forge] Fetching last session for story via API', { storySparkHistoryId });

  const response = await fetch(
    `/api/sessions/story/${encodeURIComponent(storySparkHistoryId)}/last`,
    {
      credentials: 'include',
      cache: 'no-store',
    },
  );

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? String(
            (payload as { error?: { message?: string } }).error?.message ??
              'Unable to load last session for story.',
          )
        : `Unable to load last session for story (${response.status})`;

    if (response.status === 404) {
      return { session: null, error: message };
    }

    console.error('[story-forge] Last session fetch failed', {
      storySparkHistoryId,
      status: response.status,
      message,
    });
    throw new Error(message);
  }

  const session =
    payload && typeof payload === 'object' && 'session' in payload
      ? ((payload as { session: WritingSessionResponse }).session ?? null)
      : null;

  return { session, error: null };
};
