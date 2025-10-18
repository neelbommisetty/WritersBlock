import type { NextRequest } from 'next/server';
import type {
  PromptHistoryGroupedResponse,
  PromptHistoryListResponse,
} from '@writers-block/api/src/server';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { token } = await requireAuthToken();
    const url = new URL(request.url);

    const result = await proxyRequest<PromptHistoryGroupedResponse | PromptHistoryListResponse>(
      `/prompt/history${url.search}`,
      {
        method: 'GET',
        authToken: token,
      },
    );

    if (!result.ok) {
      return proxyFailure(
        Object.assign(new Error('Failed to load prompt history'), {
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
