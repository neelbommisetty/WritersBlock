import type { PlotPoint } from '@writers-block/story-prompt-generator';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type PlotPointsResponse = {
  readonly plotPoints: readonly PlotPoint[];
};

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { token } = await requireAuthToken();
    const payload = await proxyJson<PlotPointsResponse>('/plot-points', { authToken: token });
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
