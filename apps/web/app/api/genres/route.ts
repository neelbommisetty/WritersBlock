import type { Genre } from '@writers-block/story-prompt-generator';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyJson } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

export const revalidate = ONE_DAY_IN_SECONDS;

type GenresResponse = {
  readonly genres: readonly Genre[];
};

export async function GET() {
  try {
    const { token } = await requireAuthToken();
    const payload = await proxyJson<GenresResponse>('/genres', { authToken: token });
    return proxySuccess(payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
