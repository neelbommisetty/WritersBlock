import type { Context } from 'hono';
import { generateStorySpark } from '@writers-block/story-spark-generator';
import { createLogger } from '@writers-block/logger';
import {
  findGenreById,
  findPlotPointById,
  findWorldSettingById,
  listGenres,
  listPlotPoints,
  listWorldSettings,
} from '../../catalog/service.js';
import { StorySparkRequestSchema } from '../../storySpark/contract.js';
import { createStorySparkHistory } from '../../storySparkHistory/service.js';
import { capturePromptEvent } from '../../analytics/posthog.js';
import { ensureAuthenticated } from '../auth.js';
import {
  buildResponseGenre,
  buildStorySparkPayload,
  cloneValue,
  formatErrorResponse,
  pickRandom,
  resolveDistinctId,
} from '../utils.js';

const logger = createLogger('api:storySpark');

export const createStorySpark = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  logger.info('POST /story-sparks - Request received', { distinctId });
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
};

export const createRandomStorySpark = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  logger.info('GET /story-sparks/random - Request received', { distinctId });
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
};
