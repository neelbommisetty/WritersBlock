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

type RandomStorySparkResponse = {
  readonly storySpark: GenerateStorySparkResult;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: StorySparkHistoryEntry;
};

export async function GET() {
  try {
    const { token } = await requireAuthToken();
    const payload = await proxyJson<RandomStorySparkResponse>('/story-sparks/random', {
      authToken: token,
    });
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
