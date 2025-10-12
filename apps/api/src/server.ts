import { Hono } from 'hono';
import {
  findGenreById,
  findPlotPointById,
  findWorldSettingById,
  generatePrompt,
  listGenres,
  listPlotPoints,
  listWorldSettings,
  type Genre,
  type GenreSubgenre,
  type PlotPoint,
  type WorldSetting,
} from '@writers-block/story-prompt-generator';
import { z } from 'zod';
import { createLogger } from '@writers-block/logger';

type ResolvedSubgenre = {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
};

const PromptRequestSchema = z.object({
  genreId: z.string().min(1, 'genreId is required'),
  subgenreId: z.string().min(1, 'subgenreId is required'),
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

const toResolvedSubgenre = (entry: GenreSubgenre | string): ResolvedSubgenre => {
  if (typeof entry === 'string') {
    return { id: entry, name: entry } satisfies ResolvedSubgenre;
  }

  return {
    id: entry.id,
    name: entry.name ?? entry.id,
    description: entry.description,
  } satisfies ResolvedSubgenre;
};

const resolveSubgenre = (genre: Genre, subgenreId: string): ResolvedSubgenre | undefined => {
  const entries = genre.subgenres ?? [];
  const match = entries.find((entry) => (typeof entry === 'string' ? entry === subgenreId : entry.id === subgenreId));

  if (!match) {
    return undefined;
  }

  return toResolvedSubgenre(match);
};

const createFallbackSubgenre = (genre: Genre): ResolvedSubgenre => {
  const label = genre.name ?? genre.genre ?? 'General';
  const baseId = genre.id ?? label.toLowerCase().replace(/\s+/g, '-');

  return {
    id: `${baseId}:core`,
    name: label,
    description: genre.description,
  } satisfies ResolvedSubgenre;
};

const listGenreSubgenres = (genre: Genre): ResolvedSubgenre[] => {
  const entries = genre.subgenres ?? [];

  if (entries.length === 0) {
    return [createFallbackSubgenre(genre)];
  }

  return entries.map(toResolvedSubgenre);
};

const buildPromptGenre = (genre: Genre, subgenre: ResolvedSubgenre) => {
  const fallbackName = genre.genre ?? genre.name ?? subgenre.name;

  return {
    id: genre.id,
    genre: fallbackName,
    name: genre.name ?? fallbackName,
    subgenre: subgenre.name,
    description: subgenre.description ?? genre.description,
    voiceHints: genre.voiceHints,
    motifs: genre.motifs,
  } satisfies Record<string, unknown>;
};

const buildResponseGenre = (genre: Genre, subgenre: ResolvedSubgenre) => {
  return {
    id: genre.id ?? subgenre.id,
    name: genre.name ?? genre.genre ?? subgenre.name,
    description: subgenre.description ?? genre.description,
    voiceHints: genre.voiceHints,
    motifs: genre.motifs,
    subgenre,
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
  subgenre: ResolvedSubgenre,
  plotPoint: PlotPoint,
  setting: WorldSetting,
  options: PromptOptions,
) => ({
  genre: buildPromptGenre(genre, subgenre),
  plotPoint: cloneValue(plotPoint),
  setting: cloneValue(setting),
  ...options,
});

const formatErrorResponse = (code: string, message: string) => ({
  error: { code, message },
});

export const app = new Hono();
const logger = createLogger('api:server');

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
    const message = validation.error.issues.at(0)?.message ?? 'Invalid request payload.';
    logger.warn('Prompt request failed validation', { message });
    return c.json(
      formatErrorResponse('INVALID_REQUEST', message),
      400,
    );
  }

  const { genreId, subgenreId, plotPointId, worldSettingId, ...options } = validation.data;

  logger.debug('Processing prompt request', {
    genreId,
    subgenreId,
    plotPointId,
    worldSettingId,
  });

  const genre = findGenreById(genreId);
  if (!genre) {
    logger.warn('Prompt request referenced unknown genre', { genreId });
    return c.json(formatErrorResponse('GENRE_NOT_FOUND', `No genre found for id "${genreId}".`), 400);
  }

  const resolvedSubgenre = resolveSubgenre(genre, subgenreId);
  if (!resolvedSubgenre) {
    logger.warn('Prompt request referenced unknown subgenre', {
      genreId,
      subgenreId,
    });
    return c.json(
      formatErrorResponse('SUBGENRE_NOT_FOUND', `No subgenre found for id "${subgenreId}" in genre "${genreId}".`),
      400,
    );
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
    const prompt = await generatePrompt(buildPromptPayload(genre, resolvedSubgenre, plotPoint, worldSetting, options));

    logger.info('Generated prompt for request', {
      genreId,
      subgenreId: resolvedSubgenre.id,
      plotPointId,
      worldSettingId,
      durationMs: Date.now() - start,
    });

    return c.json({
      prompt,
      genre: buildResponseGenre(genre, resolvedSubgenre),
      plotPoint: cloneValue(plotPoint),
      worldSetting: cloneValue(worldSetting),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error while generating prompt.';
    logger.error('Prompt generation failed for request', {
      genreId,
      subgenreId,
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
    const subgenre = pickRandom(listGenreSubgenres(genre), 'subgenres');
    const plotPoint = pickRandom(listPlotPoints(), 'plot points');
    const worldSetting = pickRandom(listWorldSettings(), 'world settings');

    const prompt = await generatePrompt(buildPromptPayload(genre, subgenre, plotPoint, worldSetting, {}));

    logger.info('Generated random prompt', {
      genreId: genre.id ?? subgenre.id,
      subgenreId: subgenre.id,
      plotPointId: plotPoint.id,
      worldSettingId: worldSetting.id,
      durationMs: Date.now() - start,
    });

    return c.json({
      prompt,
      genre: buildResponseGenre(genre, subgenre),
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

export type App = typeof app;
export type PromptRequestBody = PromptRequest;
