import { Hono, type Context } from 'hono';
import { clerkMiddleware, getAuth } from '@hono/clerk-auth';
import {
  generateStorySpark,
  type Genre,
  type PlotPoint,
  type WorldSetting,
} from '@writers-block/story-spark-generator';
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
  createStorySparkHistory,
  findStorySparkHistoryForUser,
  listStorySparkHistory,
  updateStorySparkHistory,
} from './storySparkHistory/service.js';
import type {
  StorySparkHistoryEntry,
  StorySparkHistoryFilterOptions,
  StorySparkHistoryListResponse,
  StorySparkHistoryUpdatePayload,
} from './storySparkHistory/types.js';
import { StorySparkRequestSchema } from './storySpark/contract.js';
import {
  EvaluateWritingSessionSchema,
  UpdateWritingSessionSchema,
  WritingSessionIdSchema,
} from './sessions/contract.js';
import {
  recordWritingSessionEvaluation,
  saveWritingSession,
  fetchSessionForUser,
  fetchLastSessionForStory,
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

const UpdateStorySparkHistorySchema = z
  .object({
    isFavorite: z.boolean().optional(),
  })
  .refine((value) => value.isFavorite !== undefined, 'At least one field must be provided.');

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

const buildStorySparkGenre = (genre: Genre) => ({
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

const buildStorySparkPayload = (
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

const buildStorySparkContext = (history: StorySparkHistoryEntry): PromptContext => ({
  storySparkHistoryId: history.id,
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

const parseHistoryQuery = (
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

type AuthCheckResult = { response: Response } | { userId: string };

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

app.post('/story-sparks', async (c) => {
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
    logger.warn('Received invalid JSON payload for /story-sparks');
    capturePromptEvent({
      event: 'storySpark.invalid_json',
      distinctId,
      properties: {
        route: '/story-sparks',
        method: 'POST',
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = StorySparkRequestSchema.safeParse(body);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    const message = firstIssue?.message ?? 'Invalid request payload.';
    logger.warn('Story spark request failed validation', { message });
    capturePromptEvent({
      event: 'storySpark.validation_failed',
      distinctId,
      properties: {
        route: '/story-sparks',
        method: 'POST',
        errorCode: 'INVALID_REQUEST',
      },
    });
    return c.json(formatErrorResponse('INVALID_REQUEST', message), 400);
  }

  const { genreId, plotPointId, worldSettingId, includeHint } = validation.data;
  const includeHintFlag = includeHint ?? true;

  logger.debug('Processing story spark request', {
    genreId,
    plotPointId,
    worldSettingId,
  });

  const genre = await findGenreById(genreId);
  if (!genre) {
    logger.warn('Story spark request referenced unknown genre', { genreId });
    capturePromptEvent({
      event: 'storySpark.genre_not_found',
      distinctId,
      properties: {
        route: '/story-sparks',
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
    logger.warn('Story spark request referenced unknown plot point', { plotPointId });
    capturePromptEvent({
      event: 'storySpark.plot_point_not_found',
      distinctId,
      properties: {
        route: '/story-sparks',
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
    logger.warn('Story spark request referenced unknown world setting', { worldSettingId });
    capturePromptEvent({
      event: 'storySpark.world_setting_not_found',
      distinctId,
      properties: {
        route: '/story-sparks',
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
    const storySparkResult = await generateStorySpark(
      buildStorySparkPayload(genre, plotPoint, worldSetting, includeHintFlag),
    );

    let historyEntry;

    try {
      historyEntry = await createStorySparkHistory({
        userId: authCheck.userId,
        genre,
        plotPoint,
        worldSetting,
        storySpark: storySparkResult,
        includeHint: includeHintFlag,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error while storing story spark history.';
      logger.error('Failed to persist story spark history entry', {
        genreId,
        plotPointId,
        worldSettingId,
        error: message,
      });
      capturePromptEvent({
        event: 'storySpark.history_persist_failed',
        distinctId,
        properties: {
          route: '/story-sparks',
          method: 'POST',
          genreId,
          plotPointId,
          worldSettingId,
          errorCode: 'STORY_SPARK_HISTORY_PERSIST_FAILED',
          error: message,
        },
      });
      return c.json(
        formatErrorResponse(
          'STORY_SPARK_HISTORY_PERSIST_FAILED',
          'Unable to store story spark history for this request.',
        ),
        500,
      );
    }

    logger.info('Generated story spark for request', {
      genreId,
      plotPointId,
      worldSettingId,
      historyId: historyEntry.id,
      durationMs: Date.now() - start,
    });

    capturePromptEvent({
      event: 'storySpark.generated',
      distinctId,
      properties: {
        route: '/story-sparks',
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
      storySpark: storySparkResult,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
      history: historyEntry,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while generating story spark.';
    logger.error('Story spark generation failed for request', {
      genreId,
      plotPointId,
      worldSettingId,
      error: message,
      durationMs: Date.now() - start,
    });
    capturePromptEvent({
      event: 'storySpark.generation_failed',
      distinctId,
      properties: {
        route: '/story-sparks',
        method: 'POST',
        genreId,
        plotPointId,
        worldSettingId,
        durationMs: Date.now() - start,
        generationType: 'custom',
        errorCode: 'STORY_SPARK_GENERATION_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('STORY_SPARK_GENERATION_FAILED', message), 500);
  }
});

app.get('/story-sparks/random', async (c) => {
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

    const storySparkResult = await generateStorySpark(
      buildStorySparkPayload(genre, plotPoint, worldSetting, true),
    );

    let historyEntry;

    try {
      historyEntry = await createStorySparkHistory({
        userId: authCheck.userId,
        genre,
        plotPoint,
        worldSetting,
        storySpark: storySparkResult,
        includeHint: true,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error while storing story spark history.';
      logger.error('Failed to persist story spark history entry for random story spark', {
        genreId: genre.id,
        plotPointId: plotPoint.id,
        worldSettingId: worldSetting.id,
        error: message,
      });
      capturePromptEvent({
        event: 'storySpark.history_persist_failed',
        distinctId,
        properties: {
          route: '/story-sparks/random',
          method: 'GET',
          genreId: genre.id,
          plotPointId: plotPoint.id,
          worldSettingId: worldSetting.id,
          errorCode: 'STORY_SPARK_HISTORY_PERSIST_FAILED',
          error: message,
        },
      });
      return c.json(
        formatErrorResponse(
          'STORY_SPARK_HISTORY_PERSIST_FAILED',
          'Unable to store story spark history for this request.',
        ),
        500,
      );
    }

    logger.info('Generated random story spark', {
      genreId: genre.id,
      plotPointId: plotPoint.id,
      worldSettingId: worldSetting.id,
      historyId: historyEntry.id,
      durationMs: Date.now() - start,
    });

    capturePromptEvent({
      event: 'storySpark.generated',
      distinctId,
      properties: {
        route: '/story-sparks/random',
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
      storySpark: storySparkResult,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
      history: historyEntry,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while generating story spark.';
    logger.error('Random story spark generation failed', {
      error: message,
      durationMs: Date.now() - start,
    });
    capturePromptEvent({
      event: 'storySpark.generation_failed',
      distinctId,
      properties: {
        route: '/story-sparks/random',
        method: 'GET',
        durationMs: Date.now() - start,
        generationType: 'random',
        errorCode: 'STORY_SPARK_GENERATION_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('STORY_SPARK_GENERATION_FAILED', message), 500);
  }
});

app.get('/story-sparks', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  const route = '/story-sparks';
  const method = 'GET';

  const url = new URL(c.req.url, 'http://localhost');
  const parsed = parseHistoryQuery(url);

  if (!parsed.success) {
    logger.warn('Prompt history query failed validation', { reason: parsed.message });
    capturePromptEvent({
      event: 'storySpark.history_query_invalid',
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

  let entries: StorySparkHistoryListResponse['storySparks'] = [];

  try {
    entries = await listStorySparkHistory({
      userId: authCheck.userId,
      filters: parsed.filters,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unknown error while retrieving story spark history.';
    logger.error('Failed to retrieve story spark history', { error: message });
    capturePromptEvent({
      event: 'storySpark.history_query_failed',
      distinctId,
      properties: {
        route,
        method,
        durationMs: Date.now() - start,
        errorCode: 'STORY_SPARK_HISTORY_QUERY_FAILED',
        error: message,
        filters: parsed.filters,
      },
    });
    return c.json(formatErrorResponse('STORY_SPARK_HISTORY_QUERY_FAILED', message), 500);
  }

  const response: StorySparkHistoryListResponse = {
    total: entries.length,
    storySparks: entries,
  };

  capturePromptEvent({
    event: 'storySpark.history_listed',
    distinctId,
    properties: {
      route,
      method,
      durationMs: Date.now() - start,
      total: entries.length,
      filters: parsed.filters,
    },
  });

  return c.json(response);
});

app.get('/story-sparks/:historyId', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const rawHistoryId = c.req.param('historyId') ?? '';
  const historyId = rawHistoryId.trim();

  if (historyId.length === 0) {
    return c.json(
      formatErrorResponse('INVALID_HISTORY_ID', 'historyId parameter is required.'),
      400,
    );
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();
  const route = `/story-sparks/${historyId}`;
  const method = 'GET';

  try {
    const entry = await findStorySparkHistoryForUser({
      userId: authCheck.userId,
      storySparkHistoryId: historyId,
    });

    if (!entry) {
      logger.warn('Story spark history entry not found', {
        historyId,
        userId: authCheck.userId,
      });
      capturePromptEvent({
        event: 'storySpark.history_not_found',
        distinctId,
        properties: {
          route,
          method,
          durationMs: Date.now() - start,
          historyId,
          errorCode: 'STORY_SPARK_HISTORY_NOT_FOUND',
        },
      });
      return c.json(
        formatErrorResponse(
          'STORY_SPARK_HISTORY_NOT_FOUND',
          'Story spark history entry was not found.',
        ),
        404,
      );
    }

    capturePromptEvent({
      event: 'storySpark.history_viewed',
      distinctId,
      properties: {
        route,
        method,
        durationMs: Date.now() - start,
        historyId,
      },
    });

    logger.info('Story spark history entry retrieved', {
      historyId,
      userId: authCheck.userId,
      durationMs: Date.now() - start,
    });

    return c.json({ storySpark: entry });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unknown error while retrieving story spark history.';
    logger.error('Failed to retrieve story spark history entry', { historyId, error: message });
    capturePromptEvent({
      event: 'storySpark.history_query_failed',
      distinctId,
      properties: {
        route,
        method,
        durationMs: Date.now() - start,
        historyId,
        errorCode: 'STORY_SPARK_HISTORY_QUERY_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('STORY_SPARK_HISTORY_QUERY_FAILED', message), 500);
  }
});

app.patch('/story-sparks/:historyId', async (c) => {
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

  const validation = UpdateStorySparkHistorySchema.safeParse(payload);
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid request payload.';
    return c.json(formatErrorResponse('INVALID_REQUEST', message), 400);
  }

  const updates: StorySparkHistoryUpdatePayload = validation.data;

  let updated;

  try {
    updated = await updateStorySparkHistory({
      userId: authCheck.userId,
      storySparkHistoryId: trimmedHistoryId,
      updates,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while updating story spark history.';
    logger.error('Failed to update story spark history entry', {
      historyId: trimmedHistoryId,
      error: message,
    });
    return c.json(formatErrorResponse('STORY_SPARK_HISTORY_UPDATE_FAILED', message), 500);
  }

  if (!updated) {
    return c.json(
      formatErrorResponse(
        'STORY_SPARK_HISTORY_NOT_FOUND',
        'Story spark history entry was not found.',
      ),
      404,
    );
  }

  logger.info('Updated story spark history entry', {
    historyId: trimmedHistoryId,
    ...(updates.isFavorite !== undefined ? { isFavorite: updates.isFavorite } : {}),
  });

  capturePromptEvent({
    event: 'storySpark.history_updated',
    distinctId: resolveDistinctId(c),
    properties: {
      route: `/story-sparks/${trimmedHistoryId}`,
      method: 'PATCH',
      historyId: trimmedHistoryId,
      ...(updates.isFavorite !== undefined ? { isFavorite: updates.isFavorite } : {}),
    },
  });

  return c.json({ storySpark: updated });
});

app.get('/sessions/:sessionId', async (c) => {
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
      event: 'session.load_invalid',
      distinctId,
      properties: {
        route: `/sessions/${rawSessionId}`,
        method: 'GET',
        sessionId: rawSessionId,
        errorCode: 'INVALID_SESSION_ID',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_ID', message), 400);
  }

  const sessionId = sessionIdValidation.data;

  try {
    const session = await fetchSessionForUser({
      sessionId,
      userId: authCheck.userId,
    });

    if (!session) {
      capturePromptEvent({
        event: 'session.load_not_found',
        distinctId,
        properties: {
          route: `/sessions/${sessionId}`,
          method: 'GET',
          sessionId,
          errorCode: 'SESSION_NOT_FOUND',
          durationMs: Date.now() - start,
        },
      });
      return c.json(formatErrorResponse('SESSION_NOT_FOUND', 'Writing session not found.'), 404);
    }

    capturePromptEvent({
      event: 'session.load_succeeded',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'GET',
        sessionId,
        storySparkHistoryId: session.storySparkHistoryId ?? null,
        hasContent: session.content !== null,
        hasCurrentEvaluation: session.currentEvaluationId !== null,
        durationMs: Date.now() - start,
      },
    });

    const response: { session: WritingSessionResponse } = {
      session: mapSessionToResponse(session),
    };

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error loading session.';

    capturePromptEvent({
      event: 'session.load_failure',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'GET',
        sessionId,
        errorCode: 'LOAD_FAILED',
        durationMs: Date.now() - start,
      },
    });

    logger.error('Failed to load writing session', {
      sessionId,
      error: message,
    });

    return c.json(formatErrorResponse('LOAD_FAILED', 'Failed to load writing session.'), 500);
  }
});

app.get('/sessions/story/:storySparkHistoryId/last', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();

  const rawStorySparkHistoryId = c.req.param('storySparkHistoryId') ?? '';
  const storySparkHistoryId = rawStorySparkHistoryId.trim();

  if (storySparkHistoryId.length === 0) {
    capturePromptEvent({
      event: 'session.load_last_invalid',
      distinctId,
      properties: {
        route: '/sessions/story/:storySparkHistoryId/last',
        method: 'GET',
        storySparkHistoryId: rawStorySparkHistoryId,
        errorCode: 'INVALID_STORY_SPARK_HISTORY_ID',
      },
    });
    return c.json(
      formatErrorResponse(
        'INVALID_STORY_SPARK_HISTORY_ID',
        'storySparkHistoryId parameter is required.',
      ),
      400,
    );
  }

  try {
    const session = await fetchLastSessionForStory({
      storySparkHistoryId,
      userId: authCheck.userId,
    });

    if (!session) {
      capturePromptEvent({
        event: 'session.load_last_not_found',
        distinctId,
        properties: {
          route: `/sessions/story/${storySparkHistoryId}/last`,
          method: 'GET',
          storySparkHistoryId,
          errorCode: 'NO_SESSION_FOUND',
          durationMs: Date.now() - start,
        },
      });
      return c.json(
        formatErrorResponse('NO_SESSION_FOUND', 'No writing session found for this story.'),
        404,
      );
    }

    capturePromptEvent({
      event: 'session.load_last_succeeded',
      distinctId,
      properties: {
        route: `/sessions/story/${storySparkHistoryId}/last`,
        method: 'GET',
        storySparkHistoryId,
        sessionId: session.id,
        hasContent: session.content !== null,
        hasCurrentEvaluation: session.currentEvaluationId !== null,
        durationMs: Date.now() - start,
      },
    });

    const response: { session: WritingSessionResponse } = {
      session: mapSessionToResponse(session),
    };

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error loading last session.';

    capturePromptEvent({
      event: 'session.load_last_failure',
      distinctId,
      properties: {
        route: `/sessions/story/${storySparkHistoryId}/last`,
        method: 'GET',
        storySparkHistoryId,
        errorCode: 'LOAD_FAILED',
        durationMs: Date.now() - start,
      },
    });

    logger.error('Failed to load last writing session for story', {
      storySparkHistoryId,
      error: message,
    });

    return c.json(
      formatErrorResponse('LOAD_FAILED', 'Failed to load last writing session for story.'),
      500,
    );
  }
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

  const storySparkHistoryId =
    body.storySparkHistoryId === undefined ? undefined : (body.storySparkHistoryId ?? null);

  if (typeof storySparkHistoryId === 'string') {
    const history = await findStorySparkHistoryForUser({
      userId: authCheck.userId,
      storySparkHistoryId,
    });

    if (!history) {
      capturePromptEvent({
        event: 'session.save_invalid',
        distinctId,
        properties: {
          route: `/sessions/${sessionId}`,
          method: 'PATCH',
          sessionId,
          storySparkHistoryId,
          errorCode: 'STORY_SPARK_HISTORY_NOT_FOUND',
        },
      });
      return c.json(
        formatErrorResponse(
          'STORY_SPARK_HISTORY_NOT_FOUND',
          'Story spark history entry was not found for the current user.',
        ),
        404,
      );
    }
  }

  try {
    const session = await saveWritingSession({
      sessionId,
      userId: authCheck.userId,
      storySparkHistoryId,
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
        storySparkHistoryId: session.storySparkHistoryId ?? null,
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
        storySparkHistoryId,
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
  if (session.storySparkHistoryId) {
    const storySparkHistory = await findStorySparkHistoryForUser({
      userId: authCheck.userId,
      storySparkHistoryId: session.storySparkHistoryId,
    });
    if (storySparkHistory) {
      promptContext = buildStorySparkContext(storySparkHistory);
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

    // Note: In the future, we could pass adherenceResult to nextSteps
    // for more contextual suggestions, but the API service wrapper
    // doesn't currently support this. The package supports it, so this
    // could be enhanced by adding adherenceResult parameter to NextStepsRequest.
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
          : (adherenceResult.durationMs ?? nextStepsResult.durationMs ?? null),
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
        storySparkHistoryId: updatedSession?.storySparkHistoryId ?? null,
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
        storySparkHistoryId: session.storySparkHistoryId ?? null,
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
export type { StorySparkRequestBody } from './storySpark/contract.js';

export type {
  StorySparkHistoryEntry,
  StorySparkHistoryListResponse,
  StorySparkHistoryUpdatePayload,
} from './storySparkHistory/types.js';

export default app;
