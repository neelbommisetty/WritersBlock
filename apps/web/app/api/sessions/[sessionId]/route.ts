import type { NextRequest } from 'next/server';
import type { WritingSessionResponse } from '@writers-block/api/src/sessions/types';
import type { UpdateWritingSessionPayload } from '@writers-block/api/src/sessions/contract';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;

  if (!sessionId || sessionId.trim().length === 0) {
    return proxyFailure(
      Object.assign(new Error('sessionId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_SESSION_ID', message: 'sessionId parameter is required.' } },
      }),
    );
  }

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<{ session: WritingSessionResponse }>(
      `/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'GET',
        authToken: token,
      },
    );

    if (!result.ok) {
      return proxyFailure(
        Object.assign(new Error('Failed to load writing session'), {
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;

  if (!sessionId || sessionId.trim().length === 0) {
    return proxyFailure(
      Object.assign(new Error('sessionId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_SESSION_ID', message: 'sessionId parameter is required.' } },
      }),
    );
  }

  let payload: UpdateWritingSessionPayload;

  try {
    payload = (await request.json()) as UpdateWritingSessionPayload;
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
    const result = await proxyRequest<{ session: WritingSessionResponse }>(
      `/sessions/${encodeURIComponent(sessionId)}`,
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
        Object.assign(new Error('Failed to update writing session'), {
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

