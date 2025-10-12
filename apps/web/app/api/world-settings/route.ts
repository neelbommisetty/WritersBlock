import type { WorldSetting } from '@writers-block/story-prompt-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type WorldSettingsResponse = {
  readonly worldSettings: readonly WorldSetting[];
};

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const payload = await proxyJson<WorldSettingsResponse>('/world-settings');
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
