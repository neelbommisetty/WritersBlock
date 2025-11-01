import { createLogger } from '@writers-block/logger';
import type { NextRequest } from 'next/server';
import type {
  StorySparkHistoryEntry,
  StorySparkHistoryUpdatePayload,
} from '@writers-block/api/src/storySparkHistory/types';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:story-sparks:history:[historyId]');

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ historyId: string }> },
) {
  const start = Date.now();
  const { historyId } = await context.params;

  if (!historyId || historyId.trim().length === 0) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/story-sparks/history/[historyId] - Invalid historyId parameter', {
      durationMs,
    });
    return proxyFailure(
      Object.assign(new Error('historyId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_HISTORY_ID', message: 'historyId parameter is required.' } },
      }),
    );
  }

  logger.info('GET /api/story-sparks/history/[historyId] - Request received', { historyId });

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<{ storySpark: StorySparkHistoryEntry }>(
      `/story-sparks/${encodeURIComponent(historyId)}`,
      {
        method: 'GET',
        authToken: token,
      },
    );

    if (!result.ok) {
      const durationMs = Date.now() - start;
      logger.error('GET /api/story-sparks/history/[historyId] - Request failed', {
        durationMs,
        historyId,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to load story spark history entry'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('GET /api/story-sparks/history/[historyId] - Request succeeded', {
      durationMs,
      historyId,
    });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/story-sparks/history/[historyId] - Request failed', {
      durationMs,
      historyId,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ historyId: string }> },
) {
  const start = Date.now();
  const { historyId } = await context.params;

  if (!historyId || historyId.trim().length === 0) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /api/story-sparks/history/[historyId] - Invalid historyId parameter', {
      durationMs,
    });
    return proxyFailure(
      Object.assign(new Error('historyId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_HISTORY_ID', message: 'historyId parameter is required.' } },
      }),
    );
  }

  logger.info('PATCH /api/story-sparks/history/[historyId] - Request received', { historyId });

  let payload: StorySparkHistoryUpdatePayload;

  try {
    payload = (await request.json()) as StorySparkHistoryUpdatePayload;
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /api/story-sparks/history/[historyId] - Invalid JSON payload', {
      durationMs,
      historyId,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(
      Object.assign(new Error('Invalid JSON payload'), {
        status: 400,
        payload: { error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } },
      }),
    );
  }

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<{ storySpark: StorySparkHistoryEntry }>(
      `/story-sparks/${encodeURIComponent(historyId)}`,
      {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        authToken: token,
      },
    );

    if (!result.ok) {
      const durationMs = Date.now() - start;
      logger.error('PATCH /api/story-sparks/history/[historyId] - Request failed', {
        durationMs,
        historyId,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to update story spark history'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('PATCH /api/story-sparks/history/[historyId] - Request succeeded', {
      durationMs,
      historyId,
    });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /api/story-sparks/history/[historyId] - Request failed', {
      durationMs,
      historyId,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
