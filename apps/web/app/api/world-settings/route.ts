import { createLogger } from '@writers-block/logger';
import type { WorldSetting } from '@writers-block/story-spark-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:world-settings');

type WorldSettingsResponse = {
  readonly worldSettings: readonly WorldSetting[];
};

export async function GET() {
  const start = Date.now();
  logger.info('GET /api/world-settings - Request received');

  try {
    const payload = await proxyJson<WorldSettingsResponse>('/world-settings');
    const durationMs = Date.now() - start;
    logger.info('GET /api/world-settings - Request succeeded', { durationMs });
    return proxySuccess(payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/world-settings - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
