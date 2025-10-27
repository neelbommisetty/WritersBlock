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

type StorySparkResponse = {
  readonly storySpark: GenerateStorySparkResult;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: StorySparkHistoryEntry;
};

export async function GET(request: NextRequest) {
  try {
    const { token } = await requireAuthToken();
    const url = new URL(request.url);

    const result = await proxyRequest<StorySparkHistoryListResponse>(
      `/story-sparks${url.search}`,
      {
        method: 'GET',
        authToken: token,
      },
    );

    if (!result.ok) {
      return proxyFailure(
        Object.assign(new Error('Failed to load story sparks'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    return proxySuccess(result.payload);
  } catch (error) {
    return proxyFailure(error);
  }
}

export async function POST(request: NextRequest) {
  let body: StorySparkRequestBody;

  try {
    body = (await request.json()) as StorySparkRequestBody;
  } catch {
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
      return proxyFailure(
        Object.assign(new Error('Story spark creation failed'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    return proxySuccess(result.payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
