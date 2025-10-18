import type { NextRequest } from 'next/server';
import type { GeneratePromptResult, PlotPoint, WorldSetting } from '@writers-block/story-prompt-generator';
import type { PromptHistoryEntry } from '@writers-block/api/src/history/types';
import type { PromptRequestBody } from '@writers-block/api/src/prompt/contract';

import type { PromptGenreSummary } from '@/lib/api/client';

import { requireAuthToken } from '@/lib/server/auth';
import { proxyRequest } from '@/lib/server/api-proxy';
import { proxyFailure, proxySuccess } from '@/lib/server/next-proxy';

type PromptResponse = {
  readonly prompt: GeneratePromptResult;
  readonly genre: PromptGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
  readonly history: PromptHistoryEntry;
};

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let body: PromptRequestBody;

  try {
    body = (await request.json()) as PromptRequestBody;
  } catch {
    return proxyFailure(
      Object.assign(new Error('Invalid JSON payload'), {
        status: 400,
        payload: { error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } },
      }),
    );
  }

  try {
    const { token } = await requireAuthToken();
    const result = await proxyRequest<PromptResponse>('/prompt', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(body satisfies PromptRequestBody),
      authToken: token,
    });

    if (!result.ok) {
      return proxyFailure(
        Object.assign(new Error('Prompt creation failed'), {
          status: result.status,
          payload: result.payload,
        }),
      );
    }

    return proxySuccess(result.payload);
  } catch (error) {
    return proxyFailure(error);
  }
}
