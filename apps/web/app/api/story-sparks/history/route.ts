import { createLogger } from '@writers-block/logger';
import type { NextRequest } from 'next/server';
import type { StorySparkHistoryListResponse } from '@writers-block/api/src/storySparkHistory/types';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:story-sparks:history');

export async function GET(request: NextRequest) {
  const start = Date.now();
  const url = new URL(request.url);
  logger.info('GET /api/story-sparks/history - Request received', { searchParams: url.search });

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<StorySparkHistoryListResponse>(
      `/story-sparks${url.search}`,
      {
        method: 'GET',
        authToken: token,
      },
    );

    if (!result.ok) {
      const durationMs = Date.now() - start;
      logger.error('GET /api/story-sparks/history - Request failed', {
        durationMs,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to load story spark history'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('GET /api/story-sparks/history - Request succeeded', { durationMs });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/story-sparks/history - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
