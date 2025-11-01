import { createLogger } from '@writers-block/logger';
import type { NextRequest } from 'next/server';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:sessions');

interface WritingSessionsListResponse {
  sessions: Array<{
    id: string;
    storySparkHistoryId: string | null;
    title: string | null;
    status: string;
    includePromptAdherence: boolean;
    content: unknown;
    plainText: string | null;
    currentEvaluationId: string | null;
    currentEvaluation: unknown | null;
    createdAt: string;
    updatedAt: string;
  }>;
  total: number;
}

export async function GET(request: NextRequest) {
  const start = Date.now();
  const url = new URL(request.url);
  logger.info('GET /api/sessions - Request received', { searchParams: url.search });

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<WritingSessionsListResponse>(`/sessions${url.search}`, {
      method: 'GET',
      authToken: token,
    });

    if (!result.ok) {
      const durationMs = Date.now() - start;
      logger.error('GET /api/sessions - Request failed', {
        durationMs,
        status: result.status,
      });
      return proxyFailure(
        Object.assign(new Error('Failed to load writing sessions'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    const durationMs = Date.now() - start;
    logger.info('GET /api/sessions - Request succeeded', { durationMs });
    return proxySuccess(result.payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/sessions - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}

