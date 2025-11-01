import type { NextRequest } from 'next/server';
import type { WritingSessionResponse } from '@writers-block/api/src/sessions/types';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ storySparkHistoryId: string }> },
) {
  const { storySparkHistoryId } = await context.params;

  if (!storySparkHistoryId || storySparkHistoryId.trim().length === 0) {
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
      return proxyFailure(
        Object.assign(new Error('Failed to load last writing session for story'), {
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

