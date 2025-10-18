import type { GeneratePromptResult, PlotPoint, WorldSetting } from '@writers-block/story-prompt-generator';
import type { PromptHistoryEntry } from '@writers-block/api/src/history/types';

import type { PromptGenreSummary } from '@/lib/api/client';

import { proxyJson } from '@/lib/server/api-proxy';
import { requireAuthToken } from '@/lib/server/auth';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type RandomPromptResponse = {
  readonly prompt: GeneratePromptResult;
  readonly genre: PromptGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: PromptHistoryEntry;
};

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { token } = await requireAuthToken();
    const payload = await proxyJson<RandomPromptResponse>('/prompt/random', {
      authToken: token,
    });
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
