import { createLogger } from '@writers-block/logger';
import type { NextRequest } from 'next/server';
import type {
  GenerateStorySparkResult,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-spark-generator';
import type {
  StorySparkHistoryEntry,
  StorySparkHistoryListResponse,
} from '@writers-block/api/src/storySparkHistory/types';
import type { StorySparkRequestBody } from '@writers-block/api/src/storySpark/contract';

import type { StorySparkGenreSummary } from '@/lib/api/client';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:story-sparks');

type StorySparkResponse = {
  readonly storySpark: GenerateStorySparkResult;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: StorySparkHistoryEntry;
};

export async function GET(request: NextRequest) {
  const start = Date.now();
  const url = new URL(request.url);
  logger.info('GET /api/story-sparks - Request received', { searchParams: url.search });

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
      logger.error('GET /api/story-sparks - Request failed', {
        durationMs,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to load story sparks'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('GET /api/story-sparks - Request succeeded', { durationMs });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/story-sparks - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}

export async function POST(request: NextRequest) {
  const start = Date.now();
  logger.info('POST /api/story-sparks - Request received');

  let body: StorySparkRequestBody;

  try {
    body = (await request.json()) as StorySparkRequestBody;
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('POST /api/story-sparks - Invalid JSON payload', {
      durationMs,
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
    const result = await proxyRequest<StorySparkResponse>('/story-sparks', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(body satisfies StorySparkRequestBody),
      authToken: token,
    });

    if (!result.ok) {
      const durationMs = Date.now() - start;
      logger.error('POST /api/story-sparks - Request failed', {
        durationMs,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Story spark creation failed'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('POST /api/story-sparks - Request succeeded', { durationMs });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('POST /api/story-sparks - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
