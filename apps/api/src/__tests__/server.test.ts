import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionAuthObject } from '@clerk/backend';

type StoryPromptModule = typeof import('@writers-block/story-prompt-generator');
type CatalogServiceModule = typeof import('../catalog/service.js');
type HistoryServiceModule = typeof import('../history/service.js');

type GeneratePromptArgs = Parameters<StoryPromptModule['generatePrompt']>;
type GeneratePromptReturn = ReturnType<StoryPromptModule['generatePrompt']>;

type ListGenresArgs = Parameters<CatalogServiceModule['listGenres']>;
type ListGenresReturn = ReturnType<CatalogServiceModule['listGenres']>;

type ListPlotPointsArgs = Parameters<CatalogServiceModule['listPlotPoints']>;
type ListPlotPointsReturn = ReturnType<CatalogServiceModule['listPlotPoints']>;

type ListWorldSettingsArgs = Parameters<CatalogServiceModule['listWorldSettings']>;
type ListWorldSettingsReturn = ReturnType<CatalogServiceModule['listWorldSettings']>;

type FindGenreArgs = Parameters<CatalogServiceModule['findGenreById']>;
type FindGenreReturn = ReturnType<CatalogServiceModule['findGenreById']>;

type FindPlotPointArgs = Parameters<CatalogServiceModule['findPlotPointById']>;
type FindPlotPointReturn = ReturnType<CatalogServiceModule['findPlotPointById']>;

type FindWorldSettingArgs = Parameters<CatalogServiceModule['findWorldSettingById']>;
type FindWorldSettingReturn = ReturnType<CatalogServiceModule['findWorldSettingById']>;

type CreatePromptHistoryArgs = Parameters<HistoryServiceModule['createPromptHistory']>;
type CreatePromptHistoryReturn = ReturnType<HistoryServiceModule['createPromptHistory']>;

type ListPromptHistoryArgs = Parameters<HistoryServiceModule['listPromptHistory']>;
type ListPromptHistoryReturn = ReturnType<HistoryServiceModule['listPromptHistory']>;

type GroupPromptHistoryArgs = Parameters<HistoryServiceModule['groupPromptHistory']>;
type GroupPromptHistoryReturn = ReturnType<HistoryServiceModule['groupPromptHistory']>;

type UpdatePromptHistoryArgs = Parameters<HistoryServiceModule['updatePromptHistory']>;
type UpdatePromptHistoryReturn = ReturnType<HistoryServiceModule['updatePromptHistory']>;

const authState = vi.hoisted(() => ({
  current: null as SessionAuthObject | null,
}));

vi.mock('@hono/clerk-auth', () => ({
  clerkMiddleware: () => async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
    c.set('clerkAuth', () => authState.current);
    await next();
  },
  getAuth: (c: { get: (key: string) => unknown }) => {
    const authFn = c.get('clerkAuth');
    return typeof authFn === 'function' ? (authFn as () => SessionAuthObject | null)() : null;
  },
}));

const generatePromptMock = vi.fn<GeneratePromptArgs, GeneratePromptReturn>();
const ensureCatalogsSeededMock = vi.fn<[], Promise<void>>();
const listGenresMock = vi.fn<ListGenresArgs, ListGenresReturn>();
const listPlotPointsMock = vi.fn<ListPlotPointsArgs, ListPlotPointsReturn>();
const listWorldSettingsMock = vi.fn<ListWorldSettingsArgs, ListWorldSettingsReturn>();
const findGenreByIdMock = vi.fn<FindGenreArgs, FindGenreReturn>();
const findPlotPointByIdMock = vi.fn<FindPlotPointArgs, FindPlotPointReturn>();
const findWorldSettingByIdMock = vi.fn<FindWorldSettingArgs, FindWorldSettingReturn>();
const createPromptHistoryMock = vi.fn<CreatePromptHistoryArgs, CreatePromptHistoryReturn>();
const listPromptHistoryMock = vi.fn<ListPromptHistoryArgs, ListPromptHistoryReturn>();
const groupPromptHistoryMock = vi.fn<GroupPromptHistoryArgs, GroupPromptHistoryReturn>();
const updatePromptHistoryMock = vi.fn<UpdatePromptHistoryArgs, UpdatePromptHistoryReturn>();

const baseGenre = {
  id: 'fantasy.epic',
  name: 'Epic Fantasy',
  description: 'Sweeping quests and ancient prophecies.',
} as const;

const basePlotPoint = {
  id: 'plot.call-to-adventure',
  plotPoint: 'Call to Adventure',
  premise: 'A hero is summoned to leave their village.',
  conflict: 'The path forward is full of unknown perils.',
  novelty: 'traditional' as const,
} as const;

const baseWorldSetting = {
  id: 'setting.mystic-forest',
  name: 'Mystic Forest',
  description: 'An ancient forest humming with arcane energy.',
  worldTime: 'Dusk',
  scale: 'Regional',
  worldType: 'Mythic Realm',
  novelty: 'traditional' as const,
} as const;

const basePromptHistory = {
  id: 'history_123',
  status: 'BACKLOG' as const,
  isFavorite: false,
  includeHint: true,
  createdAt: new Date('2024-01-01T00:00:00.000Z').toISOString(),
  updatedAt: new Date('2024-01-01T00:00:00.000Z').toISOString(),
  prompt: {
    title: 'Shadows of the Canopy',
    body: 'Write about a young mage charting the glowing forest.',
    hint: 'Lean into sensory details that highlight the mystery.',
  },
  genre: {
    id: baseGenre.id,
    name: baseGenre.name,
    description: baseGenre.description,
  },
  plotPoint: {
    id: basePlotPoint.id,
    name: basePlotPoint.plotPoint,
    premise: basePlotPoint.premise,
    conflict: basePlotPoint.conflict,
    novelty: basePlotPoint.novelty,
    description: `${basePlotPoint.premise}\n\n${basePlotPoint.conflict}`,
  },
  worldSetting: {
    id: baseWorldSetting.id,
    name: baseWorldSetting.name,
    description: baseWorldSetting.description,
    worldTime: baseWorldSetting.worldTime,
    scale: baseWorldSetting.scale,
    worldType: baseWorldSetting.worldType,
  },
} as const;

const clone = <T>(value: T): T => structuredClone(value);

const assertDefined = <T>(value: T | undefined, message: string): asserts value is T => {
  if (value === undefined) {
    throw new Error(message);
  }
};

const configureProviderDefaultsMock = vi.fn();
const capturePromptEventMock = vi.fn();

vi.mock('../bootstrapProviders.js', () => ({
  configureProviderDefaults: configureProviderDefaultsMock,
}));

vi.mock('../analytics/posthog.js', () => ({
  capturePromptEvent: capturePromptEventMock,
  shutdownPosthog: vi.fn(),
}));

vi.mock('@writers-block/story-prompt-generator', (): StoryPromptModule => ({
  generatePrompt: generatePromptMock,
}));

vi.mock('../catalog/service.js', (): CatalogServiceModule => ({
  ensureCatalogsSeeded: ensureCatalogsSeededMock,
  listGenres: listGenresMock,
  listPlotPoints: listPlotPointsMock,
  listWorldSettings: listWorldSettingsMock,
  findGenreById: findGenreByIdMock,
  findPlotPointById: findPlotPointByIdMock,
  findWorldSettingById: findWorldSettingByIdMock,
}));

vi.mock('../history/service.js', (): HistoryServiceModule => ({
  createPromptHistory: createPromptHistoryMock,
  listPromptHistory: listPromptHistoryMock,
  groupPromptHistory: groupPromptHistoryMock,
  updatePromptHistory: updatePromptHistoryMock,
}));

const loadApp = async () => import('../server.js');

describe('api server', () => {
  beforeEach(() => {
    vi.resetModules();
    configureProviderDefaultsMock.mockClear();
    capturePromptEventMock.mockReset();
    ensureCatalogsSeededMock.mockReset();
    createPromptHistoryMock.mockReset();
    listPromptHistoryMock.mockReset();
    groupPromptHistoryMock.mockReset();
    updatePromptHistoryMock.mockReset();

    process.env.CLERK_SECRET_KEY = 'sk_test_123';
    process.env.CLERK_PUBLISHABLE_KEY = 'pk_test_123';
    process.env.CLERK_JWT_TEMPLATE_NAME = 'writers-block-api';

    authState.current = { userId: 'user_123' } as SessionAuthObject;

    const genre = clone(baseGenre);
    const plotPoint = clone(basePlotPoint);
    const worldSetting = clone(baseWorldSetting);

    ensureCatalogsSeededMock.mockResolvedValue();

    listGenresMock.mockResolvedValue([clone(baseGenre)]);
    listPlotPointsMock.mockResolvedValue([clone(basePlotPoint)]);
    listWorldSettingsMock.mockResolvedValue([clone(baseWorldSetting)]);

    findGenreByIdMock.mockImplementation((id) =>
      Promise.resolve(id === genre.id ? clone(genre) : undefined),
    );
    findPlotPointByIdMock.mockImplementation((id) =>
      Promise.resolve(id === plotPoint.id ? clone(plotPoint) : undefined),
    );
    findWorldSettingByIdMock.mockImplementation((id) =>
      Promise.resolve(id === worldSetting.id ? clone(worldSetting) : undefined),
    );

    createPromptHistoryMock.mockResolvedValue(clone(basePromptHistory));
    listPromptHistoryMock.mockResolvedValue([clone(basePromptHistory)]);
    groupPromptHistoryMock.mockReturnValue({
      favorites: [],
      inProgress: [],
      completed: [],
      backlog: [clone(basePromptHistory)],
      archived: [],
    });
    updatePromptHistoryMock.mockResolvedValue(clone(basePromptHistory));
    generatePromptMock.mockResolvedValue({
      title: 'Shadows of the Canopy',
      prompt: 'Write about a young mage charting the glowing forest.',
      hint: 'Lean into sensory details that highlight the mystery.',
    });
  });

  afterEach(() => {
    generatePromptMock.mockReset();
    listGenresMock.mockReset();
    listPlotPointsMock.mockReset();
    listWorldSettingsMock.mockReset();
    findGenreByIdMock.mockReset();
    findPlotPointByIdMock.mockReset();
    findWorldSettingByIdMock.mockReset();
    capturePromptEventMock.mockReset();
    ensureCatalogsSeededMock.mockReset();
    createPromptHistoryMock.mockReset();
    listPromptHistoryMock.mockReset();
    groupPromptHistoryMock.mockReset();
    updatePromptHistoryMock.mockReset();

    delete process.env.CLERK_SECRET_KEY;
    delete process.env.CLERK_PUBLISHABLE_KEY;
    delete process.env.CLERK_JWT_TEMPLATE_NAME;
    authState.current = null;
  });

  it('reports api health without requiring authentication', async () => {
    authState.current = null;
    const { app } = await loadApp();

    expect(ensureCatalogsSeededMock).toHaveBeenCalledTimes(1);

    const response = await app.request('/');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      message: 'All systems operational.',
    });
  });

  it('returns preset catalogs for each list endpoint', async () => {
    const { app } = await loadApp();

    const genresResponse = await app.request('/genres');
    expect(await genresResponse.json()).toEqual({ genres: [clone(baseGenre)] });

    const plotPointsResponse = await app.request('/plot-points');
    expect(await plotPointsResponse.json()).toEqual({ plotPoints: [clone(basePlotPoint)] });

    const settingsResponse = await app.request('/world-settings');
    expect(await settingsResponse.json()).toEqual({ worldSettings: [clone(baseWorldSetting)] });
  });

  it('allows unauthenticated access to list endpoints', async () => {
    authState.current = null;
    const { app } = await loadApp();

    const genresResponse = await app.request('/genres');
    expect(genresResponse.status).toBe(200);
    expect(await genresResponse.json()).toEqual({ genres: [clone(baseGenre)] });

    const plotPointsResponse = await app.request('/plot-points');
    expect(plotPointsResponse.status).toBe(200);
    expect(await plotPointsResponse.json()).toEqual({ plotPoints: [clone(basePlotPoint)] });

    const settingsResponse = await app.request('/world-settings');
    expect(settingsResponse.status).toBe(200);
    expect(await settingsResponse.json()).toEqual({ worldSettings: [clone(baseWorldSetting)] });
  });

  it('rejects prompt creation without authentication', async () => {
    authState.current = null;
    const { app } = await loadApp();

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'UNAUTHENTICATED' }),
      }),
    );
  });

  it('rejects prompt creation when session lacks a user id', async () => {
    authState.current = { userId: undefined } as unknown as SessionAuthObject;
    const { app } = await loadApp();

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'FORBIDDEN' }),
      }),
    );
  });

  it('generates a prompt when ids are valid', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
        includeHint: true,
      }),
    });

    expect(response.status).toBe(200);

    const payload = (await response.json()) as {
      prompt: Record<string, unknown>;
      genre: Record<string, unknown>;
      plotPoint: typeof basePlotPoint;
      worldSetting: typeof baseWorldSetting;
      history: typeof basePromptHistory;
    };

    expect(generatePromptMock).toHaveBeenCalledTimes(1);
    const [generateInput] = generatePromptMock.mock.calls[0] ?? [];
    assertDefined(generateInput, 'generatePrompt should receive input');

    expect(generateInput.genre).toEqual(baseGenre);
    expect(generateInput.plotPoint).toEqual(basePlotPoint);
    expect(generateInput.setting).toEqual(baseWorldSetting);
    expect(generateInput.includeHint).toBe(true);

    expect(payload.prompt).toEqual({
      title: 'Shadows of the Canopy',
      prompt: 'Write about a young mage charting the glowing forest.',
      hint: 'Lean into sensory details that highlight the mystery.',
    });
    expect(payload.genre).toMatchObject({
      id: baseGenre.id,
      name: baseGenre.name,
      description: baseGenre.description,
    });
    expect(payload.plotPoint).toEqual(basePlotPoint);
    expect(payload.worldSetting).toEqual(baseWorldSetting);
    expect(payload.history).toEqual(basePromptHistory);
    expect(createPromptHistoryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_123',
        genre: expect.objectContaining({ id: baseGenre.id }),
        plotPoint: expect.objectContaining({ id: basePlotPoint.id }),
        worldSetting: expect.objectContaining({ id: baseWorldSetting.id }),
        includeHint: true,
        prompt: expect.objectContaining({ title: 'Shadows of the Canopy' }),
      }),
    );
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.generated',
        properties: expect.objectContaining({ route: '/prompt', historyId: basePromptHistory.id }),
      }),
    );
  });

  it('returns 400 when JSON is malformed', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{ not valid json',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    });
    expect(generatePromptMock).not.toHaveBeenCalled();
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.invalid_json',
        properties: expect.objectContaining({
          route: '/prompt',
          errorCode: 'INVALID_JSON',
        }),
      }),
    );
  });

  it('returns 500 when prompt history persistence fails', async () => {
    const { app } = await loadApp();
    createPromptHistoryMock.mockRejectedValueOnce(new Error('database offline'));

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_HISTORY_PERSIST_FAILED' },
    });
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_persist_failed',
        properties: expect.objectContaining({
          route: '/prompt',
          errorCode: 'PROMPT_HISTORY_PERSIST_FAILED',
        }),
      }),
    );
  });

  it('returns 400 when validation fails', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ genreId: '' }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST' },
    });
    expect(generatePromptMock).not.toHaveBeenCalled();
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.validation_failed',
        properties: expect.objectContaining({
          route: '/prompt',
          errorCode: 'INVALID_REQUEST',
        }),
      }),
    );
  });

  it('returns 400 when lookups fail', async () => {
    const { app } = await loadApp();

    findGenreByIdMock.mockResolvedValueOnce(undefined);
    const missingGenreResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: 'unknown',
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
    });
    expect(missingGenreResponse.status).toBe(400);
    expect(await missingGenreResponse.json()).toEqual({
      error: {
        code: 'GENRE_NOT_FOUND',
        message: 'No genre found for id "unknown".',
      },
    });

    findPlotPointByIdMock.mockResolvedValueOnce(undefined);
    const plotPointResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: 'missing',
        worldSettingId: baseWorldSetting.id,
      }),
    });
    expect(plotPointResponse.status).toBe(400);
    expect(await plotPointResponse.json()).toEqual({
      error: {
        code: 'PLOT_POINT_NOT_FOUND',
        message: 'No plot point found for id "missing".',
      },
    });

    findWorldSettingByIdMock.mockResolvedValueOnce(undefined);
    const worldSettingResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: 'missing',
      }),
    });
    expect(worldSettingResponse.status).toBe(400);
    expect(await worldSettingResponse.json()).toEqual({
      error: {
        code: 'WORLD_SETTING_NOT_FOUND',
        message: 'No world setting found for id "missing".',
      },
    });

    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.genre_not_found',
        properties: expect.objectContaining({
          route: '/prompt',
          errorCode: 'GENRE_NOT_FOUND',
        }),
      }),
    );
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.plot_point_not_found',
        properties: expect.objectContaining({
          route: '/prompt',
          errorCode: 'PLOT_POINT_NOT_FOUND',
        }),
      }),
    );
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.world_setting_not_found',
        properties: expect.objectContaining({
          route: '/prompt',
          errorCode: 'WORLD_SETTING_NOT_FOUND',
        }),
      }),
    );
  });

  it('records analytics when prompt generation fails', async () => {
    const { app } = await loadApp();
    generatePromptMock.mockRejectedValueOnce(new Error('Model offline'));

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_GENERATION_FAILED' },
    });
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.generation_failed',
        properties: expect.objectContaining({
          route: '/prompt',
          generationType: 'custom',
          errorCode: 'PROMPT_GENERATION_FAILED',
        }),
      }),
    );
  });

  it('supports generating random prompts', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt/random');
    expect(response.status).toBe(200);

    const payload = (await response.json()) as {
      prompt: Record<string, unknown>;
      genre: Record<string, unknown>;
      plotPoint: typeof basePlotPoint;
      worldSetting: typeof baseWorldSetting;
      history: typeof basePromptHistory;
    };

    expect(generatePromptMock).toHaveBeenCalledTimes(1);
    const [randomInput] = generatePromptMock.mock.calls[0] ?? [];
    assertDefined(randomInput, 'generatePrompt should receive input');

    expect(randomInput.genre).toEqual(baseGenre);
    expect(randomInput.plotPoint).toEqual(basePlotPoint);
    expect(randomInput.setting).toEqual(baseWorldSetting);
    expect(payload.prompt).toMatchObject({
      title: 'Shadows of the Canopy',
    });
    expect(payload.plotPoint).toEqual(basePlotPoint);
    expect(payload.worldSetting).toEqual(baseWorldSetting);
    expect(payload.history).toEqual(basePromptHistory);
    expect(createPromptHistoryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_123',
        includeHint: true,
        genre: expect.objectContaining({ id: baseGenre.id }),
        plotPoint: expect.objectContaining({ id: basePlotPoint.id }),
        worldSetting: expect.objectContaining({ id: baseWorldSetting.id }),
      }),
    );
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.generated',
        properties: expect.objectContaining({ route: '/prompt/random', historyId: basePromptHistory.id }),
      }),
    );
  });

  it('returns 500 when random sampling fails', async () => {
    const { app } = await loadApp();

    listGenresMock.mockResolvedValueOnce([]);
    const response = await app.request('/prompt/random');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: 'PROMPT_GENERATION_FAILED',
        message: 'No genres available to sample.',
      },
    });
    expect(generatePromptMock).not.toHaveBeenCalled();
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.generation_failed',
        properties: expect.objectContaining({
          route: '/prompt/random',
          generationType: 'random',
          errorCode: 'PROMPT_GENERATION_FAILED',
        }),
      }),
    );
  });

  it('records analytics when random prompt generation fails downstream', async () => {
    const { app } = await loadApp();
    generatePromptMock.mockRejectedValueOnce(new Error('Provider offline'));

    const response = await app.request('/prompt/random');

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_GENERATION_FAILED' },
    });
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.generation_failed',
        properties: expect.objectContaining({
          route: '/prompt/random',
          generationType: 'random',
          errorCode: 'PROMPT_GENERATION_FAILED',
        }),
      }),
    );
  });

  it('returns 500 when random prompt history persistence fails', async () => {
    const { app } = await loadApp();
    createPromptHistoryMock.mockRejectedValueOnce(new Error('writer-db unavailable'));

    const response = await app.request('/prompt/random');

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_HISTORY_PERSIST_FAILED' },
    });
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_persist_failed',
        properties: expect.objectContaining({
          route: '/prompt/random',
          errorCode: 'PROMPT_HISTORY_PERSIST_FAILED',
        }),
      }),
    );
  });

  it('requires authentication to access prompt history', async () => {
    authState.current = null;
    const { app } = await loadApp();

    const response = await app.request('/prompt/history');
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      error: { code: 'UNAUTHENTICATED' },
    });
  });

  it('returns a flat prompt history list', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt/history?status=BACKLOG');
    expect(response.status).toBe(200);

    expect(listPromptHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      filters: expect.objectContaining({ statuses: ['BACKLOG'] }),
    });
    expect(groupPromptHistoryMock).not.toHaveBeenCalled();

    expect(await response.json()).toEqual({
      total: 1,
      prompts: [clone(basePromptHistory)],
    });

    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_listed',
        properties: expect.objectContaining({
          route: '/prompt/history',
          method: 'GET',
          responseKind: 'list',
          grouped: false,
          total: 1,
          filters: expect.objectContaining({
            statuses: ['BACKLOG'],
          }),
        }),
      }),
    );
  });

  it('returns grouped prompt history collections', async () => {
    const { app } = await loadApp();

    const grouped = {
      favorites: [clone({ ...basePromptHistory, isFavorite: true })],
      inProgress: [],
      completed: [],
      backlog: [clone(basePromptHistory)],
      archived: [],
    };
    groupPromptHistoryMock.mockReturnValueOnce(grouped);

    const response = await app.request('/prompt/history?group=collection&favorite=true');
    expect(response.status).toBe(200);

    expect(listPromptHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      filters: expect.objectContaining({ favorite: true }),
    });
    expect(groupPromptHistoryMock).toHaveBeenCalledTimes(1);

    expect(await response.json()).toEqual({
      total: 1,
      groups: grouped,
    });

    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_listed',
        properties: expect.objectContaining({
          route: '/prompt/history',
          method: 'GET',
          responseKind: 'grouped',
          grouped: true,
          total: 1,
          filters: expect.objectContaining({
            favorite: true,
          }),
        }),
      }),
    );
  });

  it('rejects invalid prompt history filters', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt/history?status=UNKNOWN');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_QUERY' },
    });
    expect(listPromptHistoryMock).not.toHaveBeenCalled();

    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_query_invalid',
        properties: expect.objectContaining({
          route: '/prompt/history',
          method: 'GET',
          errorCode: 'INVALID_QUERY',
        }),
      }),
    );
  });

  it('records analytics when prompt history retrieval fails', async () => {
    const { app } = await loadApp();
    listPromptHistoryMock.mockRejectedValueOnce(new Error('db offline'));

    const response = await app.request('/prompt/history');
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_HISTORY_QUERY_FAILED' },
    });

    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_query_failed',
        properties: expect.objectContaining({
          route: '/prompt/history',
          method: 'GET',
          errorCode: 'PROMPT_HISTORY_QUERY_FAILED',
        }),
      }),
    );
  });

  it('requires authentication to update prompt history', async () => {
    authState.current = null;
    const { app } = await loadApp();

    const response = await app.request('/prompt/history/history_123', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      error: { code: 'UNAUTHENTICATED' },
    });
  });

  it('validates prompt history update payloads', async () => {
    const { app } = await loadApp();

    const missingIdResponse = await app.request('/prompt/history/%20', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    expect(missingIdResponse.status).toBe(400);
    expect(await missingIdResponse.json()).toMatchObject({
      error: { code: 'INVALID_HISTORY_ID' },
    });

    const invalidJsonResponse = await app.request('/prompt/history/history_123', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: '{ not json',
    });
    expect(invalidJsonResponse.status).toBe(400);
    expect(await invalidJsonResponse.json()).toMatchObject({
      error: { code: 'INVALID_JSON' },
    });

    const invalidPayloadResponse = await app.request('/prompt/history/history_123', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(invalidPayloadResponse.status).toBe(400);
    expect(await invalidPayloadResponse.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST' },
    });
  });

  it('returns 404 when prompt history entry is missing', async () => {
    const { app } = await loadApp();
    updatePromptHistoryMock.mockResolvedValueOnce(undefined);

    const response = await app.request('/prompt/history/unknown', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_HISTORY_NOT_FOUND' },
    });
  });

  it('updates prompt history entries', async () => {
    const { app } = await loadApp();
    const updatedEntry = clone({ ...basePromptHistory, status: 'IN_PROGRESS' as const, isFavorite: true });
    updatePromptHistoryMock.mockResolvedValueOnce(updatedEntry);

    const response = await app.request('/prompt/history/history_123', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'IN_PROGRESS', isFavorite: true }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ prompt: updatedEntry });
    expect(updatePromptHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      historyId: 'history_123',
      updates: { status: 'IN_PROGRESS', isFavorite: true },
    });
    expect(capturePromptEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'prompt.history_updated',
        properties: expect.objectContaining({
          historyId: 'history_123',
          status: 'IN_PROGRESS',
          isFavorite: true,
        }),
      }),
    );
  });

  it('returns 500 when prompt history update fails', async () => {
    const { app } = await loadApp();
    updatePromptHistoryMock.mockRejectedValueOnce(new Error('db failure'));

    const response = await app.request('/prompt/history/history_123', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'ARCHIVED' }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: 'PROMPT_HISTORY_UPDATE_FAILED' },
    });
  });

  it('provides the Hono app as the default export', async () => {
    const { default: defaultApp, app, config } = await loadApp();

    assertDefined(defaultApp, 'default export should be defined');
    expect(defaultApp).toBe(app);
    expect(config).toMatchObject({ runtime: 'nodejs' });
    expect(configureProviderDefaultsMock).toHaveBeenCalledTimes(1);

    const response = await defaultApp.request('/genres');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ genres: [clone(baseGenre)] });
  });
});
