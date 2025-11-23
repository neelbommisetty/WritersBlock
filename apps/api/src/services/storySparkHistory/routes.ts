import type { Context } from 'hono';
import { createLogger } from '@writers-block/logger';
import {
  findStorySparkHistoryForUser,
  listStorySparkHistory,
  updateStorySparkHistory,
  countStorySparkHistory,
} from '../../storySparkHistory/service.js';
import type { StorySparkHistoryListResponse } from '../../storySparkHistory/types.js';
import { UpdateStorySparkHistorySchema } from '../../storySparkHistory/contract.js';
import { capturePromptEvent } from '../../analytics/posthog.js';
import { ensureAuthenticated } from '../auth.js';
import { formatErrorResponse, parseHistoryQuery, resolveDistinctId } from '../utils.js';

const logger = createLogger('api:storySparkHistory');

export const listStorySparks = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  const route = '/story-sparks';
  const method = 'GET';

  logger.info('GET /story-sparks - Request received', { distinctId });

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

  const limitParam = url.searchParams.get('limit');
  const offsetParam = url.searchParams.get('offset');

  const parsedLimit = limitParam !== null ? Number.parseInt(limitParam, 10) : NaN;
  const limit = Number.isNaN(parsedLimit) ? 50 : Math.max(1, Math.min(100, parsedLimit));
  const parsedOffset = offsetParam !== null ? Number.parseInt(offsetParam, 10) : NaN;
  const offset = Number.isNaN(parsedOffset) ? 0 : Math.max(0, parsedOffset);

  let entries: StorySparkHistoryListResponse['storySparks'] = [];
  let total = 0;

  try {
    [entries, total] = await Promise.all([
      listStorySparkHistory({
        userId: authCheck.userId,
        filters: parsed.filters,
        limit,
        offset,
      }),
      countStorySparkHistory({
        userId: authCheck.userId,
        filters: parsed.filters,
      }),
    ]);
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
    total,
    storySparks: entries,
  };

  const durationMs = Date.now() - start;
  logger.info('GET /story-sparks - Request succeeded', {
    durationMs,
    total,
    count: entries.length,
    limit,
    offset,
    filters: parsed.filters,
  });

  capturePromptEvent({
    event: 'storySpark.history_listed',
    distinctId,
    properties: {
      route,
      method,
      durationMs,
      total,
      count: entries.length,
      limit,
      offset,
      filters: parsed.filters,
    },
  });

  return c.json(response);
};

export const getStorySparkHistory = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const rawHistoryId = c.req.param('historyId') ?? '';
  const historyId = rawHistoryId.trim();

  if (historyId.length === 0) {
    logger.error('GET /story-sparks/[historyId] - Invalid historyId parameter', {
      historyId: rawHistoryId,
    });
    return c.json(
      formatErrorResponse('INVALID_HISTORY_ID', 'historyId parameter is required.'),
      400,
    );
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();
  const route = `/story-sparks/${historyId}`;
  const method = 'GET';

  logger.info('GET /story-sparks/[historyId] - Request received', { historyId, distinctId });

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
};

export const patchStorySparkHistory = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const historyId = c.req.param('historyId') ?? '';
  const trimmedHistoryId = historyId.trim();

  if (trimmedHistoryId.length === 0) {
    logger.error('PATCH /story-sparks/[historyId] - Invalid historyId parameter', {
      historyId,
    });
    return c.json(
      formatErrorResponse('INVALID_HISTORY_ID', 'historyId parameter is required.'),
      400,
    );
  }

  logger.info('PATCH /story-sparks/[historyId] - Request received', {
    historyId: trimmedHistoryId,
    distinctId: resolveDistinctId(c),
  });

  let payload: unknown;

  try {
    payload = await c.req.json();
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /story-sparks/[historyId] - Invalid JSON payload', {
      durationMs,
      historyId: trimmedHistoryId,
      error: error instanceof Error ? error.message : String(error),
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = UpdateStorySparkHistorySchema.safeParse(payload);
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid request payload.';
    const durationMs = Date.now() - start;
    logger.error('PATCH /story-sparks/[historyId] - Invalid request payload', {
      durationMs,
      historyId: trimmedHistoryId,
      message,
    });
    return c.json(formatErrorResponse('INVALID_REQUEST', message), 400);
  }

  const updates = validation.data;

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
    const durationMs = Date.now() - start;
    logger.error('PATCH /story-sparks/[historyId] - Failed to update', {
      durationMs,
      historyId: trimmedHistoryId,
      error: message,
    });
    return c.json(formatErrorResponse('STORY_SPARK_HISTORY_UPDATE_FAILED', message), 500);
  }

  if (!updated) {
    const durationMs = Date.now() - start;
    logger.warn('PATCH /story-sparks/[historyId] - Story spark history entry not found', {
      durationMs,
      historyId: trimmedHistoryId,
    });
    return c.json(
      formatErrorResponse(
        'STORY_SPARK_HISTORY_NOT_FOUND',
        'Story spark history entry was not found.',
      ),
      404,
    );
  }

  const durationMs = Date.now() - start;
  logger.info('PATCH /story-sparks/[historyId] - Request succeeded', {
    durationMs,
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
};
