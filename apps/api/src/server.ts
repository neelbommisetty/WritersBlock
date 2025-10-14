import { Hono, type Context } from 'hono';
import { clerkMiddleware, getAuth } from '@hono/clerk-auth';
import {
  findGenreById,
  findPlotPointById,
  findWorldSettingById,
  generatePrompt,
  listGenres,
  listPlotPoints,
  listWorldSettings,
  type Genre,
  type PlotPoint,
  type WorldSetting,
} from '@writers-block/story-prompt-generator';
import { z } from 'zod';
import { createLogger } from '@writers-block/logger';
import { configureProviderDefaults } from './bootstrapProviders.js';
import { capturePromptEvent } from './analytics/posthog.js';
import { getClerkMiddlewareConfig } from './auth.js';

const PromptRequestSchema = z.object({
  genreId: z.string().min(1, 'genreId is required'),
  plotPointId: z.string().min(1, 'plotPointId is required'),
  worldSettingId: z.string().min(1, 'worldSettingId is required'),
  creativity: z.enum(['grounded', 'balanced', 'experimental']).optional(),
  perspective: z.enum(['first', 'second', 'third']).optional(),
  audience: z.string().trim().min(3).max(140).optional(),
  includeHint: z.boolean().optional(),
  temperature: z.number().min(0).max(2).optional(),
});

type PromptRequest = z.infer<typeof PromptRequestSchema>;

type PromptOptions = Pick<
  PromptRequest,
  'creativity' | 'perspective' | 'audience' | 'includeHint' | 'temperature'
>;

const structuredCloneFn: (<T>(value: T) => T) | undefined = (
  globalThis as { structuredClone?: <T>(value: T) => T }
).structuredClone;

const cloneValue = <T>(value: T): T => {
  if (structuredCloneFn) {
    return structuredCloneFn(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
};

const resolveDistinctId = (c: Context): string | undefined => {
  const candidateContextKeys = ['userId', 'authUserId'];
  for (const key of candidateContextKeys) {
    const value = c.get(key);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  const candidateHeaders = ['x-user-id', 'x-clerk-user-id', 'x-distinct-id'];
  for (const header of candidateHeaders) {
    const value = c.req.header(header);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return undefined;
};

const resolveGenreLabel = (genre: Genre): string => genre.name ?? genre.id;

const buildPromptGenre = (genre: Genre) => ({
  id: genre.id,
  name: resolveGenreLabel(genre),
  description: genre.description,
});

const buildResponseGenre = (genre: Genre) => ({
  id: genre.id,
  name: resolveGenreLabel(genre),
  description: genre.description,
});

const pickRandom = <T>(items: readonly T[], label: string): T => {
  if (items.length === 0) {
    throw new Error(`No ${label} available to sample.`);
  }

  const index = Math.floor(Math.random() * items.length);
  return items[index];
};

const buildPromptPayload = (
  genre: Genre,
  plotPoint: PlotPoint,
  setting: WorldSetting,
  options: PromptOptions,
) => ({
  genre: buildPromptGenre(genre),
  plotPoint: cloneValue(plotPoint),
  setting: cloneValue(setting),
  ...options,
});

const formatErrorResponse = (code: string, message: string) => ({
  error: { code, message },
});

type AuthCheckResult =
  | { response: Response }
  | { userId: string };

const respondUnauthenticated = (c: Context): Response =>
  c.json(
    formatErrorResponse('UNAUTHENTICATED', 'Sign-in is required to access this resource.'),
    401,
  );

const respondForbidden = (c: Context): Response =>
  c.json(
    formatErrorResponse(
      'FORBIDDEN',
      'The current session is missing the permissions required to access this resource.',
    ),
    403,
  );

const ensureAuthenticated = (c: Context): AuthCheckResult => {
  const auth = getAuth(c);
  if (!auth) {
    return { response: respondUnauthenticated(c) };
  }

  const userId = auth.userId;
  if (!userId) {
    return { response: respondForbidden(c) };
  }

  c.set('userId', userId);
  return { userId };
};

export const app = new Hono();

app.get('/', (c) =>
  c.json({
    status: 'ok',
    message: 'All systems operational.',
  }),
);

const logger = createLogger('api:server');

configureProviderDefaults();

const clerkConfig = getClerkMiddlewareConfig();
app.use('*', clerkMiddleware(clerkConfig));

app.get('/genres', (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  return c.json({ genres: listGenres() });
});

app.get('/plot-points', (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  return c.json({ plotPoints: listPlotPoints() });
});

app.get('/world-settings', (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  return c.json({ worldSettings: listWorldSettings() });
});

app.post('/prompt', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    logger.warn('Received invalid JSON payload for /prompt');
    capturePromptEvent({
      event: 'prompt.invalid_json',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = PromptRequestSchema.safeParse(body);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    const message = firstIssue?.message ?? 'Invalid request payload.';
    logger.warn('Prompt request failed validation', { message });
    capturePromptEvent({
      event: 'prompt.validation_failed',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        errorCode: 'INVALID_REQUEST',
      },
    });
    return c.json(formatErrorResponse('INVALID_REQUEST', message), 400);
  }

  const { genreId, plotPointId, worldSettingId, ...options } = validation.data;

  logger.debug('Processing prompt request', {
    genreId,
    plotPointId,
    worldSettingId,
  });

  const genre = findGenreById(genreId);
  if (!genre) {
    logger.warn('Prompt request referenced unknown genre', { genreId });
    capturePromptEvent({
      event: 'prompt.genre_not_found',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        genreId,
        errorCode: 'GENRE_NOT_FOUND',
      },
    });
    return c.json(
      formatErrorResponse('GENRE_NOT_FOUND', `No genre found for id "${genreId}".`),
      400,
    );
  }

  const plotPoint = findPlotPointById(plotPointId);
  if (!plotPoint) {
    logger.warn('Prompt request referenced unknown plot point', { plotPointId });
    capturePromptEvent({
      event: 'prompt.plot_point_not_found',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        plotPointId,
        errorCode: 'PLOT_POINT_NOT_FOUND',
      },
    });
    return c.json(
      formatErrorResponse('PLOT_POINT_NOT_FOUND', `No plot point found for id "${plotPointId}".`),
      400,
    );
  }

  const worldSetting = findWorldSettingById(worldSettingId);
  if (!worldSetting) {
    logger.warn('Prompt request referenced unknown world setting', { worldSettingId });
    capturePromptEvent({
      event: 'prompt.world_setting_not_found',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        worldSettingId,
        errorCode: 'WORLD_SETTING_NOT_FOUND',
      },
    });
    return c.json(
      formatErrorResponse(
        'WORLD_SETTING_NOT_FOUND',
        `No world setting found for id "${worldSettingId}".`,
      ),
      400,
    );
  }

  try {
    const prompt = await generatePrompt(
      buildPromptPayload(genre, plotPoint, worldSetting, options),
    );

    logger.info('Generated prompt for request', {
      genreId,
      plotPointId,
      worldSettingId,
      durationMs: Date.now() - start,
    });

    capturePromptEvent({
      event: 'prompt.generated',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        genreId,
        plotPointId,
        worldSettingId,
        durationMs: Date.now() - start,
        generationType: 'custom',
      },
    });

    return c.json({
      prompt,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Prompt generation failed for request', {
      genreId,
      plotPointId,
      worldSettingId,
      error: message,
      durationMs: Date.now() - start,
    });
    capturePromptEvent({
      event: 'prompt.generation_failed',
      distinctId,
      properties: {
        route: '/prompt',
        method: 'POST',
        genreId,
        plotPointId,
        worldSettingId,
        durationMs: Date.now() - start,
        generationType: 'custom',
        errorCode: 'PROMPT_GENERATION_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('PROMPT_GENERATION_FAILED', message), 500);
  }
});

app.get('/prompt/random', async (c) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const start = Date.now();
  const distinctId = resolveDistinctId(c);
  try {
    const genres = listGenres();
    const genre = pickRandom(genres, 'genres');
    const plotPoint = pickRandom(listPlotPoints(), 'plot points');
    const worldSetting = pickRandom(listWorldSettings(), 'world settings');

    const prompt = await generatePrompt(buildPromptPayload(genre, plotPoint, worldSetting, {}));

    logger.info('Generated random prompt', {
      genreId: genre.id,
      plotPointId: plotPoint.id,
      worldSettingId: worldSetting.id,
      durationMs: Date.now() - start,
    });

    capturePromptEvent({
      event: 'prompt.generated',
      distinctId,
      properties: {
        route: '/prompt/random',
        method: 'GET',
        genreId: genre.id,
        plotPointId: plotPoint.id,
        worldSettingId: worldSetting.id,
        durationMs: Date.now() - start,
        generationType: 'random',
      },
    });

    return c.json({
      prompt,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Random prompt generation failed', {
      error: message,
      durationMs: Date.now() - start,
    });
    capturePromptEvent({
      event: 'prompt.generation_failed',
      distinctId,
      properties: {
        route: '/prompt/random',
        method: 'GET',
        durationMs: Date.now() - start,
        generationType: 'random',
        errorCode: 'PROMPT_GENERATION_FAILED',
        error: message,
      },
    });
    return c.json(formatErrorResponse('PROMPT_GENERATION_FAILED', message), 500);
  }
});

export const config = {
  runtime: 'nodejs',
} as const;

export type App = typeof app;
export type PromptRequestBody = PromptRequest;

export default app;
