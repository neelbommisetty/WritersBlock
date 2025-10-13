import { Hono } from 'hono';
import { handle } from 'hono/vercel';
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

const structuredCloneFn: (<T>(value: T) => T) | undefined =
  (globalThis as { structuredClone?: <T>(value: T) => T }).structuredClone;

const cloneValue = <T>(value: T): T => {
  if (structuredCloneFn) {
    return structuredCloneFn(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
};

const resolveGenreLabel = (genre: Genre): string => {
  return genre.name ?? genre.genre ?? genre.id ?? 'General';
};

const buildPromptGenre = (genre: Genre) => {
  const label = resolveGenreLabel(genre);

  return {
    id: genre.id,
    genre: label,
    name: genre.name ?? label,
    description: genre.description,
    voiceHints: genre.voiceHints,
    motifs: genre.motifs,
  } satisfies Record<string, unknown>;
};

const buildResponseGenre = (genre: Genre) => {
  const label = resolveGenreLabel(genre);

  return {
    ...(genre.id ? { id: genre.id } : {}),
    name: label,
    description: genre.description,
    voiceHints: genre.voiceHints,
    motifs: genre.motifs,
  } satisfies Record<string, unknown>;
};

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

export const app = new Hono();
const logger = createLogger('api:server');

configureProviderDefaults();

app.get('/genres', (c) => c.json({ genres: listGenres() }));

app.get('/plot-points', (c) => c.json({ plotPoints: listPlotPoints() }));

app.get('/world-settings', (c) => c.json({ worldSettings: listWorldSettings() }));

app.post('/prompt', async (c) => {
  const start = Date.now();
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    logger.warn('Received invalid JSON payload for /prompt');
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = PromptRequestSchema.safeParse(body);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    const message = firstIssue?.message ?? 'Invalid request payload.';
    logger.warn('Prompt request failed validation', { message });
    return c.json(
      formatErrorResponse('INVALID_REQUEST', message),
      400,
    );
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
    return c.json(formatErrorResponse('GENRE_NOT_FOUND', `No genre found for id "${genreId}".`), 400);
  }

  const plotPoint = findPlotPointById(plotPointId);
  if (!plotPoint) {
    logger.warn('Prompt request referenced unknown plot point', { plotPointId });
    return c.json(formatErrorResponse('PLOT_POINT_NOT_FOUND', `No plot point found for id "${plotPointId}".`), 400);
  }

  const worldSetting = findWorldSettingById(worldSettingId);
  if (!worldSetting) {
    logger.warn('Prompt request referenced unknown world setting', { worldSettingId });
    return c.json(
      formatErrorResponse('WORLD_SETTING_NOT_FOUND', `No world setting found for id "${worldSettingId}".`),
      400,
    );
  }

  try {
    const prompt = await generatePrompt(buildPromptPayload(genre, plotPoint, worldSetting, options));

    logger.info('Generated prompt for request', {
      genreId,
      plotPointId,
      worldSettingId,
      durationMs: Date.now() - start,
    });

    return c.json({
      prompt,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Prompt generation failed for request', {
      genreId,
      plotPointId,
      worldSettingId,
      error: message,
      durationMs: Date.now() - start,
    });
    return c.json(formatErrorResponse('PROMPT_GENERATION_FAILED', message), 500);
  }
});

app.get('/prompt/random', async (c) => {
  const start = Date.now();
  try {
    const genres = listGenres();
    const genre = pickRandom(genres, 'genres');
    const plotPoint = pickRandom(listPlotPoints(), 'plot points');
    const worldSetting = pickRandom(listWorldSettings(), 'world settings');

    const prompt = await generatePrompt(buildPromptPayload(genre, plotPoint, worldSetting, {}));

    logger.info('Generated random prompt', {
      genreId: genre.id ?? resolveGenreLabel(genre),
      plotPointId: plotPoint.id,
      worldSettingId: worldSetting.id,
      durationMs: Date.now() - start,
    });

    return c.json({
      prompt,
      genre: buildResponseGenre(genre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Random prompt generation failed', {
      error: message,
      durationMs: Date.now() - start,
    });
    return c.json(formatErrorResponse('PROMPT_GENERATION_FAILED', message), 500);
  }
});

const handler = handle(app);

export const config = {
  runtime: 'nodejs',
} as const;

export type App = typeof app;
export type AppHandler = typeof handler;
export type PromptRequestBody = PromptRequest;

export default handler;
