import type { NextRequest } from 'next/server';
import type { EvaluateWritingSessionPayload } from '@writers-block/api/src/sessions/contract';
import type {
  WritingSessionEvaluationResponse,
  WritingSessionResponse,
} from '@writers-block/api/src/sessions/types';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type EvaluationResponse = {
  readonly evaluation: WritingSessionEvaluationResponse;
  readonly session?: WritingSessionResponse;
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;

  if (!sessionId || sessionId.trim().length === 0) {
    return proxyFailure(
      Object.assign(new Error('sessionId parameter is required'), {
        status: 400,
        payload: {
          error: {
            code: 'INVALID_SESSION_ID',
            message: 'sessionId parameter is required.',
          },
        },
      }),
    );
  }

  let payload: EvaluateWritingSessionPayload;

  try {
    payload = (await request.json()) as EvaluateWritingSessionPayload;
  } catch {
    return proxyFailure(
      Object.assign(new Error('Invalid JSON payload'), {
        status: 400,
        payload: {
          error: {
            code: 'INVALID_JSON',
            message: 'Request body must be valid JSON.',
          },
        },
      }),
    );
  }

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<EvaluationResponse>(
      `/sessions/${encodeURIComponent(sessionId)}/evaluations`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload satisfies EvaluateWritingSessionPayload),
        authToken: token,
      },
    );

    if (!result.ok) {
      return proxyFailure(
        Object.assign(new Error('Failed to evaluate writing session'), {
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
