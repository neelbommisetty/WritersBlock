import type { Genre } from '@writers-block/story-prompt-generator';

import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type GenresResponse = {
  readonly genres: readonly Genre[];
};

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const payload = await proxyJson<GenresResponse>('/genres');
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
