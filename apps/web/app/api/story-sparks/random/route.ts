import { createLogger } from '@writers-block/logger';
import type {
  GenerateStorySparkResult,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-spark-generator';
import type { StorySparkHistoryEntry } from '@writers-block/api/src/storySparkHistory/types';

import type { StorySparkGenreSummary } from '@/lib/api/client';

import { proxyJson } from '@/lib/server/api-proxy';
import { requireAuthToken } from '@/lib/server/auth';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const logger = createLogger('web:api:story-sparks:random');

type RandomStorySparkResponse = {
  readonly storySpark: GenerateStorySparkResult;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: StorySparkHistoryEntry;
};

export async function GET() {
  const start = Date.now();
  logger.info('GET /api/story-sparks/random - Request received');

  try {
    const { token } = await requireAuthToken();
    const payload = await proxyJson<RandomStorySparkResponse>('/story-sparks/random', {
      authToken: token,
    });
    const durationMs = Date.now() - start;
    logger.info('GET /api/story-sparks/random - Request succeeded', { durationMs });
    return proxySuccess(payload);
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /api/story-sparks/random - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    return proxyFailure(error);
  }
}
