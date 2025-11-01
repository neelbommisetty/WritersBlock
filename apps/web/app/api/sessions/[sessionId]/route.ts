import { createLogger } from '@writers-block/logger';
import type { NextRequest } from 'next/server';
import type { WritingSessionResponse } from '@writers-block/api/src/sessions/types';
import type { UpdateWritingSessionPayload } from '@writers-block/api/src/sessions/contract';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:sessions:[sessionId]');

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const start = Date.now();
  const { sessionId } = await context.params;

  if (!sessionId || sessionId.trim().length === 0) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/sessions/[sessionId] - Invalid sessionId parameter', { durationMs });
    return proxyFailure(
      Object.assign(new Error('sessionId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_SESSION_ID', message: 'sessionId parameter is required.' } },
      }),
    );
  }

  logger.info('GET /api/sessions/[sessionId] - Request received', { sessionId });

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
      const durationMs = Date.now() - start;
      logger.error('GET /api/sessions/[sessionId] - Request failed', {
        durationMs,
        sessionId,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to load writing session'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('GET /api/sessions/[sessionId] - Request succeeded', { durationMs, sessionId });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/sessions/[sessionId] - Request failed', {
      durationMs,
      sessionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const start = Date.now();
  const { sessionId } = await context.params;

  if (!sessionId || sessionId.trim().length === 0) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /api/sessions/[sessionId] - Invalid sessionId parameter', { durationMs });
    return proxyFailure(
      Object.assign(new Error('sessionId parameter is required'), {
        status: 400,
        payload: { error: { code: 'INVALID_SESSION_ID', message: 'sessionId parameter is required.' } },
      }),
    );
  }

  logger.info('PATCH /api/sessions/[sessionId] - Request received', { sessionId });

  let payload: UpdateWritingSessionPayload;

  try {
    payload = (await request.json()) as UpdateWritingSessionPayload;
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /api/sessions/[sessionId] - Invalid JSON payload', {
      durationMs,
      sessionId,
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
      const durationMs = Date.now() - start;
      logger.error('PATCH /api/sessions/[sessionId] - Request failed', {
        durationMs,
        sessionId,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to update writing session'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('PATCH /api/sessions/[sessionId] - Request succeeded', { durationMs, sessionId });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('PATCH /api/sessions/[sessionId] - Request failed', {
      durationMs,
      sessionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}

