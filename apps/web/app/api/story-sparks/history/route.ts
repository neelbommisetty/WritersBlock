import type { NextRequest } from 'next/server';
import type { StorySparkHistoryListResponse } from '@writers-block/api/src/storySparkHistory/types';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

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
        Object.assign(new Error('Failed to load story spark history'), {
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
