import type { PlotPoint } from '@writers-block/story-prompt-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type PlotPointsResponse = {
  readonly plotPoints: readonly PlotPoint[];
};

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const payload = await proxyJson<PlotPointsResponse>('/plot-points');
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
