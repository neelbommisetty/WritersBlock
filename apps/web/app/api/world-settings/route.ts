import type { WorldSetting } from '@writers-block/story-prompt-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

export const revalidate = ONE_DAY_IN_SECONDS;

type WorldSettingsResponse = {
  readonly worldSettings: readonly WorldSetting[];
};

export async function GET() {
  try {
    const payload = await proxyJson<WorldSettingsResponse>('/world-settings');
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
