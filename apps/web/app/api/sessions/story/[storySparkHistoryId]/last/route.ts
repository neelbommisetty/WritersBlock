import { createLogger } from '@writers-block/logger';
import type { NextRequest } from 'next/server';
import type { WritingSessionResponse } from '@writers-block/api/src/sessions/types';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:sessions:story:[storySparkHistoryId]:last');

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ storySparkHistoryId: string }> },
) {
  const start = Date.now();
  const { storySparkHistoryId } = await context.params;

  if (!storySparkHistoryId || storySparkHistoryId.trim().length === 0) {
    const durationMs = Date.now() - start;
    logger.error(
      'GET /api/sessions/story/[storySparkHistoryId]/last - Invalid storySparkHistoryId parameter',
      { durationMs },
    );
    return proxyFailure(
      Object.assign(new Error('storySparkHistoryId parameter is required'), {
        status: 400,
        payload: {
          error: {
            code: 'INVALID_STORY_SPARK_HISTORY_ID',
            message: 'storySparkHistoryId parameter is required.',
          },
        },
      }),
    );
  }

  logger.info('GET /api/sessions/story/[storySparkHistoryId]/last - Request received', {
    storySparkHistoryId,
  });

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<{ session: WritingSessionResponse }>(
      `/sessions/story/${encodeURIComponent(storySparkHistoryId)}/last`,
      {
        method: 'GET',
        authToken: token,
      },
    );

    if (!result.ok) {
      const durationMs = Date.now() - start;
      logger.error('GET /api/sessions/story/[storySparkHistoryId]/last - Request failed', {
        durationMs,
        storySparkHistoryId,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to load last writing session for story'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('GET /api/sessions/story/[storySparkHistoryId]/last - Request succeeded', {
      durationMs,
      storySparkHistoryId,
    });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/sessions/story/[storySparkHistoryId]/last - Request failed', {
      durationMs,
      storySparkHistoryId,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
