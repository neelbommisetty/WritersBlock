import { Hono, type Context } from 'hono';
import { clerkMiddleware, getAuth } from '@hono/clerk-auth';
import { generatePrompt, type Genre, type PlotPoint, type WorldSetting } from '@writers-block/story-prompt-generator';
import type { Prisma } from '@prisma/client';
import {
  ensureCatalogsSeeded,
  findGenreById,
  findPlotPointById,
  findWorldSettingById,
  listGenres,
  listPlotPoints,
  listWorldSettings,
} from './catalog/service.js';
import { z } from 'zod';
import { createLogger } from '@writers-block/logger';
import { configureProviderDefaults } from './bootstrapProviders.js';
import { capturePromptEvent } from './analytics/posthog.js';
import { getClerkMiddlewareConfig } from './auth.js';
import {
  createPromptHistory,
  findPromptHistoryForUser,
  groupPromptHistory,
  listPromptHistory,
  updatePromptHistory,
} from './history/service.js';
import {
  PROMPT_STATUS_VALUES,
  type PromptHistoryFilterOptions,
  type PromptHistoryGroupedResponse,
  type PromptHistoryListResponse,
  type PromptHistoryEntry,
  type PromptHistoryUpdatePayload,
  type PromptStatusValue,
  isPromptStatusValue,
} from './history/types.js';
import { PromptRequestSchema } from './prompt/contract.js';
import type { PromptRequestBody } from './prompt/contract.js';
import {
  EvaluateWritingSessionSchema,
  UpdateWritingSessionSchema,
  WritingSessionIdSchema,
} from './sessions/contract.js';
import {
  recordWritingSessionEvaluation,
  saveWritingSession,
  fetchSessionForUser,
} from './sessions/service.js';
import {
  mapEvaluationToResponse,
  mapSessionToResponse,
  type WritingSessionEvaluationResponse,
  type WritingSessionResponse,
} from './sessions/types.js';
import {
  requestNextSteps,
  requestPromptAdherence,
  type PromptContext,
} from './storyEvaluation/service.js';

const UpdatePromptHistorySchema = z
  .object({
    status: z.enum(['BACKLOG', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED']).optional(),
    isFavorite: z.boolean().optional(),
  })
  .refine(
    (value) => value.status !== undefined || value.isFavorite !== undefined,
    'At least one field must be provided.',
  );

type UpdatePromptHistoryRequest = z.infer<typeof UpdatePromptHistorySchema>;

const structuredCloneFn: (<T>(value: T) => T) | undefined = (
  globalThis as { structuredClone?: <T>(value: T) => T }
).structuredClone;

const cloneValue = <T>(value: T): T => {
  if (structuredCloneFn) {
    return structuredCloneFn(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
};

const resolveDistinctId = (c: Context): string | undefined => {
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

const resolveGenreLabel = (genre: Genre): string => genre.name ?? genre.id;

const buildPromptGenre = (genre: Genre) => ({
  id: genre.id,
  name: resolveGenreLabel(genre),
  description: genre.description,
});

const buildResponseGenre = (genre: Genre) => ({
  id: genre.id,
  name: resolveGenreLabel(genre),
  description: genre.description,
});

const pickRandom = <T>(items: readonly T[], label: string): T => {
  if (items.length === 0) {
    throw new Error(`No ${label} available to sample.`);
  }

  const index = Math.floor(Math.random() * items.length);
  return items[index];
};

const buildPromptPayload = (
  genre: Genre,
  plotPoint: PlotPoint,
  setting: WorldSetting,
  includeHint: boolean | undefined,
) => ({
  genre: buildPromptGenre(genre),
  plotPoint: cloneValue(plotPoint),
  setting: cloneValue(setting),
  ...(typeof includeHint === 'boolean' ? { includeHint } : {}),
});

const buildPromptContext = (history: PromptHistoryEntry): PromptContext => ({
  promptHistoryId: history.id,
  genre: history.genre,
  plotPoint: history.plotPoint,
  worldSetting: history.worldSetting,
});

const formatErrorResponse = (code: string, message: string) => ({
  error: { code, message },
});

const parseOptionalBoolean = (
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

const parseStatuses = (
  rawValues: readonly string[],
): { success: true; value: PromptStatusValue[] } | { success: false; message: string } => {
  if (rawValues.length === 0) {
    return { success: true, value: [] };
  }

  const flattened = rawValues.flatMap((value) => value.split(','));
  const normalised = flattened
    .map((value) => value.trim())
    .filter((value): value is string => value.length > 0)
    .map((value) => value.toUpperCase());

  if (normalised.length === 0) {
    return { success: true, value: [] };
  }

  const invalid = normalised.filter((value) => !isPromptStatusValue(value));

  if (invalid.length > 0) {
    const uniqueInvalid = Array.from(new Set(invalid));
    const suffix = uniqueInvalid.length > 1 ? 'values' : 'value';
    return {
      success: false,
      message: `Unsupported status ${suffix}: ${uniqueInvalid.join(', ')}. Allowed values: ${PROMPT_STATUS_VALUES.join(', ')}.`,
    };
  }

  return {
    success: true,
    value: normalised as PromptStatusValue[],
  };
};

const parseHistoryQuery = (
  url: URL,
): { success: true; filters: PromptHistoryFilterOptions; grouped: boolean } | { success: false; message: string } => {
  const statusParam = parseStatuses(url.searchParams.getAll('status'));
  if (!statusParam.success) {
    return statusParam;
  }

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

  const filters: PromptHistoryFilterOptions = {
    ...(statusParam.value.length > 0 ? { statuses: statusParam.value } : {}),
    ...(favoriteParam.value !== undefined ? { favorite: favoriteParam.value } : {}),
    ...(trimmedGenreId ? { genreId: trimmedGenreId } : {}),
    ...(trimmedPlotPointId ? { plotPointId: trimmedPlotPointId } : {}),
    ...(trimmedWorldSettingId ? { worldSettingId: trimmedWorldSettingId } : {}),
  };

  const grouped = url.searchParams.get('group') === 'collection';

  return {
    success: true,
    filters,
    grouped,
  };
};

type AuthCheckResult =
  | { response: Response }
  | { userId: string };

const respondUnauthenticated = (c: Context): Response =>
  c.json(
    formatErrorResponse('UNAUTHENTICATED', 'Sign-in is required to access this resource.'),
    401,
  );

const respondForbidden = (c: Context): Response =>
  c.json(
    formatErrorResponse(
      'FORBIDDEN',
      'The current session is missing the permissions required to access this resource.',
    ),
    403,
  );

const ensureAuthenticated = (c: Context): AuthCheckResult => {
  const auth = getAuth(c);
  if (!auth) {
    return { response: respondUnauthenticated(c) };
  }

  const userId = auth.userId;
  if (!userId) {
    return { response: respondForbidden(c) };
  }

  c.set('userId', userId);
  return { userId };
};

export const app = new Hono();

app.get('/', (c) =>
  c.json({
    status: 'ok',
    message: 'All systems operational.',
  }),
);

const logger = createLogger('api:server');

configureProviderDefaults();

const clerkConfig = getClerkMiddlewareConfig();
app.use('*', clerkMiddleware(clerkConfig));

await ensureCatalogsSeeded();

app.get('/genres', async (c) => c.json({ genres: await listGenres() }));

app.get('/plot-points', async (c) => c.json({ plotPoints: await listPlotPoints() }));

app.get('/world-settings', async (c) => c.json({ worldSettings: await listWorldSettings() }));

app.post('/prompt', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    logger.warn('Received invalid JSON payload for /prompt');
    capturePromptEvent({
      event: 'prompt.invalid_json',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = PromptRequestSchema.safeParse(body);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    const message = firstIssue?.message ?? 'Invalid request payload.';
    logger.warn('Prompt request failed validation', { message });
    capturePromptEvent({
      event: 'prompt.validation_failed',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        errorCode: 'INVALID_REQUEST',
      },
    });
    return c.json(formatErrorResponse('INVALID_REQUEST', message), 400);
  }

  const { genreId, plotPointId, worldSettingId, includeHint } = validation.data;
  const includeHintFlag = includeHint ?? true;

  logger.debug('Processing prompt request', {
    genreId,
    plotPointId,
    worldSettingId,
  });

  const genre = await findGenreById(genreId);
  if (!genre) {
    logger.warn('Prompt request referenced unknown genre', { genreId });
    capturePromptEvent({
      event: 'prompt.genre_not_found',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        genreId,
        errorCode: 'GENRE_NOT_FOUND',
      },
    });
    return c.json(
      formatErrorResponse('GENRE_NOT_FOUND', `No genre found for id "${genreId}".`),
      400,
    );
  }

  const plotPoint = await findPlotPointById(plotPointId);
  if (!plotPoint) {
    logger.warn('Prompt request referenced unknown plot point', { plotPointId });
    capturePromptEvent({
      event: 'prompt.plot_point_not_found',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        plotPointId,
        errorCode: 'PLOT_POINT_NOT_FOUND',
      },
    });
    return c.json(
      formatErrorResponse('PLOT_POINT_NOT_FOUND', `No plot point found for id "${plotPointId}".`),
      400,
    );
  }

  const worldSetting = await findWorldSettingById(worldSettingId);
  if (!worldSetting) {
    logger.warn('Prompt request referenced unknown world setting', { worldSettingId });
    capturePromptEvent({
      event: 'prompt.world_setting_not_found',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        worldSettingId,
        errorCode: 'WORLD_SETTING_NOT_FOUND',
      },
    });
    return c.json(
      formatErrorResponse(
        'WORLD_SETTING_NOT_FOUND',
        `No world setting found for id "${worldSettingId}".`,
      ),
      400,
    );
  }

  try {
    const promptResult = await generatePrompt(
      buildPromptPayload(genre, plotPoint, worldSetting, includeHintFlag),
    );

    let historyEntry;

    try {
      historyEntry = await createPromptHistory({
        userId: authCheck.userId,
        genre,
        plotPoint,
        worldSetting,
        prompt: promptResult,
        includeHint: includeHintFlag,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error while storing prompt history.';
      logger.error('Failed to persist prompt history entry', {
        genreId,
        plotPointId,
        worldSettingId,
        error: message,
      });
      capturePromptEvent({
        event: 'prompt.history_persist_failed',
        distinctId,
        properties: {
          route: '/prompt',
          method: 'POST',
          genreId,
          plotPointId,
          worldSettingId,
          errorCode: 'PROMPT_HISTORY_PERSIST_FAILED',
          error: message,
        },
      });
      return c.json(
        formatErrorResponse(
          'PROMPT_HISTORY_PERSIST_FAILED',
          'Unable to store prompt history for this request.',
        ),
        500,
      );
    }

    logger.info('Generated prompt for request', {
      genreId,
      plotPointId,
      worldSettingId,
      historyId: historyEntry.id,
      durationMs: Date.now() - start,
    });

    capturePromptEvent({
      event: 'prompt.generated',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        genreId,
        plotPointId,
        worldSettingId,
        historyId: historyEntry.id,
        durationMs: Date.now() - start,
        generationType: 'custom',
      },
    });

    return c.json({
      prompt: promptResult,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
      history: historyEntry,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Prompt generation failed for request', {
      genreId,
      plotPointId,
      worldSettingId,
      error: message,
      durationMs: Date.now() - start,
    });
    capturePromptEvent({
      event: 'prompt.generation_failed',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        genreId,
        plotPointId,
        worldSettingId,
        durationMs: Date.now() - start,
        generationType: 'custom',
        errorCode: 'PROMPT_GENERATION_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('PROMPT_GENERATION_FAILED', message), 500);
  }
});

app.get('/prompt/random', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  try {
    const [genres, plotPoints, worldSettings] = await Promise.all([
      listGenres(),
      listPlotPoints(),
      listWorldSettings(),
    ]);

    const genre = pickRandom(genres, 'genres');
    const plotPoint = pickRandom(plotPoints, 'plot points');
    const worldSetting = pickRandom(worldSettings, 'world settings');

    const promptResult = await generatePrompt(
      buildPromptPayload(genre, plotPoint, worldSetting, true),
    );

    let historyEntry;

    try {
      historyEntry = await createPromptHistory({
        userId: authCheck.userId,
        genre,
        plotPoint,
        worldSetting,
        prompt: promptResult,
        includeHint: true,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error while storing prompt history.';
      logger.error('Failed to persist prompt history entry for random prompt', {
        genreId: genre.id,
        plotPointId: plotPoint.id,
        worldSettingId: worldSetting.id,
        error: message,
      });
      capturePromptEvent({
        event: 'prompt.history_persist_failed',
        distinctId,
        properties: {
          route: '/prompt/random',
          method: 'GET',
          genreId: genre.id,
          plotPointId: plotPoint.id,
          worldSettingId: worldSetting.id,
          errorCode: 'PROMPT_HISTORY_PERSIST_FAILED',
          error: message,
        },
      });
      return c.json(
        formatErrorResponse(
          'PROMPT_HISTORY_PERSIST_FAILED',
          'Unable to store prompt history for this request.',
        ),
        500,
      );
    }

    logger.info('Generated random prompt', {
      genreId: genre.id,
      plotPointId: plotPoint.id,
      worldSettingId: worldSetting.id,
      historyId: historyEntry.id,
      durationMs: Date.now() - start,
    });

    capturePromptEvent({
      event: 'prompt.generated',
      distinctId,
      properties: {
        route: '/prompt/random',
        method: 'GET',
        genreId: genre.id,
        plotPointId: plotPoint.id,
        worldSettingId: worldSetting.id,
        historyId: historyEntry.id,
        durationMs: Date.now() - start,
        generationType: 'random',
      },
    });

    return c.json({
      prompt: promptResult,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
      history: historyEntry,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Random prompt generation failed', {
      error: message,
      durationMs: Date.now() - start,
    });
    capturePromptEvent({
      event: 'prompt.generation_failed',
      distinctId,
      properties: {
        route: '/prompt/random',
        method: 'GET',
        durationMs: Date.now() - start,
        generationType: 'random',
        errorCode: 'PROMPT_GENERATION_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('PROMPT_GENERATION_FAILED', message), 500);
  }
});

app.get('/prompt/history', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  const route = '/prompt/history';
  const method = 'GET';

  const url = new URL(c.req.url, 'http://localhost');
  const parsed = parseHistoryQuery(url);

  if (!parsed.success) {
    logger.warn('Prompt history query failed validation', { reason: parsed.message });
    capturePromptEvent({
      event: 'prompt.history_query_invalid',
      distinctId,
      properties: {
        route,
        method,
        durationMs: Date.now() - start,
        errorCode: 'INVALID_QUERY',
        reason: parsed.message,
      },
    });
    return c.json(formatErrorResponse('INVALID_QUERY', parsed.message), 400);
  }

  let entries: PromptHistoryListResponse['prompts'] = [];

  try {
    entries = await listPromptHistory({
      userId: authCheck.userId,
      filters: parsed.filters,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while retrieving prompt history.';
    logger.error('Failed to retrieve prompt history', { error: message });
    capturePromptEvent({
      event: 'prompt.history_query_failed',
      distinctId,
      properties: {
        route,
        method,
        durationMs: Date.now() - start,
        errorCode: 'PROMPT_HISTORY_QUERY_FAILED',
        error: message,
        filters: parsed.filters,
        grouped: parsed.grouped,
      },
    });
    return c.json(formatErrorResponse('PROMPT_HISTORY_QUERY_FAILED', message), 500);
  }

  const baseProperties = {
    route,
    method,
    durationMs: Date.now() - start,
    total: entries.length,
    grouped: parsed.grouped,
    filters: parsed.filters,
  };

  if (parsed.grouped) {
    const groups = groupPromptHistory(entries);
    const response: PromptHistoryGroupedResponse = {
      total: entries.length,
      groups,
    };
    capturePromptEvent({
      event: 'prompt.history_listed',
      distinctId,
      properties: {
        ...baseProperties,
        responseKind: 'grouped',
      },
    });
    return c.json(response);
  }

  const response: PromptHistoryListResponse = {
    total: entries.length,
    prompts: entries,
  };

  capturePromptEvent({
    event: 'prompt.history_listed',
    distinctId,
    properties: {
      ...baseProperties,
      responseKind: 'list',
    },
  });

  return c.json(response);
});

app.patch('/prompt/history/:historyId', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const historyId = c.req.param('historyId') ?? '';
  const trimmedHistoryId = historyId.trim();

  if (trimmedHistoryId.length === 0) {
    return c.json(
      formatErrorResponse('INVALID_HISTORY_ID', 'historyId parameter is required.'),
      400,
    );
  }

  let payload: unknown;

  try {
    payload = await c.req.json();
  } catch {
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = UpdatePromptHistorySchema.safeParse(payload);
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid request payload.';
    return c.json(formatErrorResponse('INVALID_REQUEST', message), 400);
  }

  const updates: PromptHistoryUpdatePayload = validation.data;

  let updated;

  try {
    updated = await updatePromptHistory({
      userId: authCheck.userId,
      historyId: trimmedHistoryId,
      updates,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while updating prompt history.';
    logger.error('Failed to update prompt history entry', { historyId: trimmedHistoryId, error: message });
    return c.json(formatErrorResponse('PROMPT_HISTORY_UPDATE_FAILED', message), 500);
  }

  if (!updated) {
    return c.json(
      formatErrorResponse('PROMPT_HISTORY_NOT_FOUND', 'Prompt history entry was not found.'),
      404,
    );
  }

  logger.info('Updated prompt history entry', {
    historyId: trimmedHistoryId,
    ...(updates.status ? { status: updates.status } : {}),
    ...(updates.isFavorite !== undefined ? { isFavorite: updates.isFavorite } : {}),
  });

  capturePromptEvent({
    event: 'prompt.history_updated',
    distinctId: resolveDistinctId(c),
    properties: {
      route: `/prompt/history/${trimmedHistoryId}`,
      method: 'PATCH',
      historyId: trimmedHistoryId,
      ...(updates.status ? { status: updates.status } : {}),
      ...(updates.isFavorite !== undefined ? { isFavorite: updates.isFavorite } : {}),
    },
  });

  return c.json({ prompt: updated });
});

app.patch('/sessions/:sessionId', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();

  const rawSessionId = c.req.param('sessionId') ?? '';
  const sessionIdValidation = WritingSessionIdSchema.safeParse(rawSessionId);
  if (!sessionIdValidation.success) {
    const message = sessionIdValidation.error.issues[0]?.message ?? 'Invalid session id.';
    capturePromptEvent({
      event: 'session.save_invalid',
      distinctId,
      properties: {
        route: `/sessions/${rawSessionId}`,
        method: 'PATCH',
        sessionId: rawSessionId,
        errorCode: 'INVALID_SESSION_ID',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_ID', message), 400);
  }

  const sessionId = sessionIdValidation.data;

  let payload: unknown;
  try {
    payload = await c.req.json();
  } catch {
    capturePromptEvent({
      event: 'session.save_invalid',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = UpdateWritingSessionSchema.safeParse(payload);
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid session update payload.';
    capturePromptEvent({
      event: 'session.save_invalid',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        errorCode: 'INVALID_SESSION_UPDATE',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_UPDATE', message), 400);
  }

  const body = validation.data;

  const promptHistoryId =
    body.promptHistoryId === undefined ? undefined : body.promptHistoryId ?? null;

  if (typeof promptHistoryId === 'string') {
    const history = await findPromptHistoryForUser({
      userId: authCheck.userId,
      historyId: promptHistoryId,
    });

    if (!history) {
      capturePromptEvent({
        event: 'session.save_invalid',
        distinctId,
        properties: {
          route: `/sessions/${sessionId}`,
          method: 'PATCH',
          sessionId,
          promptHistoryId,
          errorCode: 'PROMPT_HISTORY_NOT_FOUND',
        },
      });
      return c.json(
        formatErrorResponse(
          'PROMPT_HISTORY_NOT_FOUND',
          'Prompt history entry was not found for the current user.',
        ),
        404,
      );
    }
  }

  try {
    const session = await saveWritingSession({
      sessionId,
      userId: authCheck.userId,
      promptHistoryId,
      status: body.status,
      includePromptAdherence: body.includePromptAdherence,
      content:
        body.content === undefined ? undefined : (body.content as Prisma.InputJsonValue | null),
      plainText: body.plainText ?? undefined,
    });

    capturePromptEvent({
      event: 'session.save_succeeded',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        promptHistoryId: session.promptHistoryId ?? null,
        includePromptAdherence: session.includePromptAdherence,
        status: session.status,
        durationMs: Date.now() - start,
      },
    });

    const response: { session: WritingSessionResponse } = {
      session: mapSessionToResponse(session),
    };

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error during session save.';
    const errorCode = message === 'FORBIDDEN_SESSION_ACCESS' ? 'FORBIDDEN' : 'SESSION_SAVE_FAILED';

    capturePromptEvent({
      event: 'session.save_failed',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        promptHistoryId,
        errorCode,
        durationMs: Date.now() - start,
      },
    });

    if (errorCode === 'FORBIDDEN') {
      return respondForbidden(c);
    }

    logger.error('Failed to persist writing session', {
      sessionId,
      error: message,
    });

    return c.json(
      formatErrorResponse('SESSION_SAVE_FAILED', 'Failed to persist writing session.'),
      500,
    );
  }
});

app.post('/sessions/:sessionId/evaluations', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const route = `/sessions/${c.req.param('sessionId') ?? ''}/evaluations`;
  const requestStart = Date.now();

  const sessionIdValidation = WritingSessionIdSchema.safeParse(c.req.param('sessionId') ?? '');
  if (!sessionIdValidation.success) {
    const message = sessionIdValidation.error.issues[0]?.message ?? 'Invalid session id.';
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        errorCode: 'INVALID_SESSION_ID',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_ID', message), 400);
  }

  const sessionId = sessionIdValidation.data;

  let payload: unknown;
  try {
    payload = await c.req.json();
  } catch {
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = EvaluateWritingSessionSchema.safeParse(payload ?? {});
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid evaluation payload.';
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        errorCode: 'INVALID_EVALUATION_REQUEST',
      },
    });
    return c.json(formatErrorResponse('INVALID_EVALUATION_REQUEST', message), 400);
  }

  const session = await fetchSessionForUser({
    sessionId,
    userId: authCheck.userId,
  });

  if (!session) {
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        errorCode: 'SESSION_NOT_FOUND',
      },
    });
    return c.json(formatErrorResponse('SESSION_NOT_FOUND', 'Writing session not found.'), 404);
  }

  const includePromptAdherence =
    validation.data.includePromptAdherence ?? session.includePromptAdherence;

  let promptContext: PromptContext | undefined;
  if (session.promptHistoryId) {
    const promptHistory = await findPromptHistoryForUser({
      userId: authCheck.userId,
      historyId: session.promptHistoryId,
    });
    if (promptHistory) {
      promptContext = buildPromptContext(promptHistory);
    }
  }

  const brainDump = {
    plainText: session.contentText ?? '',
    richText: session.content ?? null,
  };

  try {
    const adherenceResult = includePromptAdherence
      ? await requestPromptAdherence({
          sessionId,
          userId: authCheck.userId,
          includePromptAdherence,
          brainDump,
          promptContext,
        })
      : {
          promptAdherenceScore: null,
          breakdown: null,
          metadata: null,
          durationMs: null,
        };

    const nextStepsResult = await requestNextSteps({
      sessionId,
      userId: authCheck.userId,
      includePromptAdherence,
      brainDump,
      promptContext,
    });

    const evaluation = await recordWritingSessionEvaluation({
      sessionId,
      userId: authCheck.userId,
      includePromptAdherence,
      promptAdherenceScore: adherenceResult.promptAdherenceScore,
      breakdown: adherenceResult.breakdown as Prisma.InputJsonValue | null,
      nextSteps: nextStepsResult.nextSteps as Prisma.InputJsonValue | null,
      metadata: {
        adherence: adherenceResult.metadata,
        nextSteps: nextStepsResult.metadata,
      } as Prisma.InputJsonValue,
      durationMs:
        adherenceResult.durationMs !== null && nextStepsResult.durationMs !== null
          ? adherenceResult.durationMs + nextStepsResult.durationMs
          : adherenceResult.durationMs ?? nextStepsResult.durationMs ?? null,
    });

    if (!evaluation) {
      capturePromptEvent({
        event: 'brainDump.evaluate.failure',
        distinctId,
        properties: {
          route,
          method: 'POST',
          sessionId,
          errorCode: 'SESSION_NOT_FOUND',
        },
      });
      return c.json(formatErrorResponse('SESSION_NOT_FOUND', 'Writing session not found.'), 404);
    }

    const updatedSession = await fetchSessionForUser({
      sessionId,
      userId: authCheck.userId,
    });

    const durationMs = Date.now() - requestStart;

    capturePromptEvent({
      event: 'brainDump.evaluate.success',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        promptHistoryId: updatedSession?.promptHistoryId ?? null,
        includePromptAdherence,
        promptAdherenceScore: evaluation.promptAdherenceScore ?? null,
        durationMs,
      },
    });

    const response: {
      evaluation: WritingSessionEvaluationResponse;
      session?: WritingSessionResponse;
    } = {
      evaluation: mapEvaluationToResponse(evaluation),
      ...(updatedSession ? { session: mapSessionToResponse(updatedSession) } : {}),
    };

    return c.json(response, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown evaluation failure.';

    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        promptHistoryId: session.promptHistoryId ?? null,
        includePromptAdherence,
        errorCode: 'EVALUATION_FAILED',
        durationMs: Date.now() - requestStart,
      },
    });

    logger.error('Failed to evaluate writing session', {
      sessionId,
      error: message,
    });

    return c.json(
      formatErrorResponse('EVALUATION_FAILED', 'Writing session evaluation failed.'),
      502,
    );
  }
});

export const config = {
  runtime: 'nodejs',
} as const;

export type App = typeof app;
export type { PromptRequestBody } from './prompt/contract.js';

export {
  PROMPT_STATUS_VALUES,
  type PromptHistoryEntry,
  type PromptHistoryGroupedResponse,
  type PromptHistoryGroups,
  type PromptHistoryGroupKey,
  type PromptHistoryListResponse,
  type PromptHistoryUpdatePayload,
  type PromptStatusValue,
} from './history/types.js';

export default app;
