import { createLogger } from '@writers-block/logger';
import type { Genre } from '@writers-block/story-spark-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:genres');

type GenresResponse = {
  readonly genres: readonly Genre[];
};

export async function GET() {
  const start = Date.now();
  logger.info('GET /api/genres - Request received');

  try {
    const payload = await proxyJson<GenresResponse>('/genres');
    const durationMs = Date.now() - start;
    logger.info('GET /api/genres - Request succeeded', { durationMs });
    return proxySuccess(payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/genres - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
