import type { NextRequest } from 'next/server';
import type { PromptHistoryEntry, PromptHistoryUpdatePayload } from '@writers-block/api/src/server';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, context: { params: { historyId: string } }) {
  const historyId = context.params.historyId;

  if (!historyId || historyId.trim().length === 0) {
    return proxyFailure(
      Object.assign(new Error('historyId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_HISTORY_ID', message: 'historyId parameter is required.' } },
      }),
    );
  }

  let payload: PromptHistoryUpdatePayload;

  try {
    payload = (await request.json()) as PromptHistoryUpdatePayload;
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
    const result = await proxyRequest<{ prompt: PromptHistoryEntry }>(
      `/prompt/history/${encodeURIComponent(historyId)}`,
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
      return proxyFailure(
        Object.assign(new Error('Failed to update prompt history'), {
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
