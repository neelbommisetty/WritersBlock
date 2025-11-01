import { createLogger } from '@writers-block/logger';
import type { PlotPoint } from '@writers-block/story-spark-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:plot-points');

type PlotPointsResponse = {
  readonly plotPoints: readonly PlotPoint[];
};

export async function GET() {
  const start = Date.now();
  logger.info('GET /api/plot-points - Request received');

  try {
    const payload = await proxyJson<PlotPointsResponse>('/plot-points');
    const durationMs = Date.now() - start;
    logger.info('GET /api/plot-points - Request succeeded', { durationMs });
    return proxySuccess(payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/plot-points - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
