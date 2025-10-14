import type { PlotPoint } from '@writers-block/story-prompt-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

export const revalidate = ONE_DAY_IN_SECONDS;

type PlotPointsResponse = {
  readonly plotPoints: readonly PlotPoint[];
};

export async function GET() {
  try {
    const payload = await proxyJson<PlotPointsResponse>('/plot-points');
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
