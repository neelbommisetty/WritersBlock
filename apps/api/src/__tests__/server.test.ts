import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type StoryPromptModule = typeof import('@writers-block/story-prompt-generator');

type GeneratePromptArgs = Parameters<StoryPromptModule['generatePrompt']>;
type GeneratePromptReturn = ReturnType<StoryPromptModule['generatePrompt']>;

type ListGenresArgs = Parameters<StoryPromptModule['listGenres']>;
type ListGenresReturn = ReturnType<StoryPromptModule['listGenres']>;

type ListPlotPointsArgs = Parameters<StoryPromptModule['listPlotPoints']>;
type ListPlotPointsReturn = ReturnType<StoryPromptModule['listPlotPoints']>;

type ListWorldSettingsArgs = Parameters<StoryPromptModule['listWorldSettings']>;
type ListWorldSettingsReturn = ReturnType<StoryPromptModule['listWorldSettings']>;

type FindGenreArgs = Parameters<StoryPromptModule['findGenreById']>;
type FindGenreReturn = ReturnType<StoryPromptModule['findGenreById']>;

type FindPlotPointArgs = Parameters<StoryPromptModule['findPlotPointById']>;
type FindPlotPointReturn = ReturnType<StoryPromptModule['findPlotPointById']>;

type FindWorldSettingArgs = Parameters<StoryPromptModule['findWorldSettingById']>;
type FindWorldSettingReturn = ReturnType<StoryPromptModule['findWorldSettingById']>;

const generatePromptMock = vi.fn<GeneratePromptArgs, GeneratePromptReturn>();
const listGenresMock = vi.fn<ListGenresArgs, ListGenresReturn>();
const listPlotPointsMock = vi.fn<ListPlotPointsArgs, ListPlotPointsReturn>();
const listWorldSettingsMock = vi.fn<ListWorldSettingsArgs, ListWorldSettingsReturn>();
const findGenreByIdMock = vi.fn<FindGenreArgs, FindGenreReturn>();
const findPlotPointByIdMock = vi.fn<FindPlotPointArgs, FindPlotPointReturn>();
const findWorldSettingByIdMock = vi.fn<FindWorldSettingArgs, FindWorldSettingReturn>();

const baseGenre = {
  id: 'fantasy',
  name: 'Fantasy',
  description: 'Stories of magic and wonder.',
  voiceHints: ['lyrical'],
  motifs: ['quest'],
  subgenres: [
    { id: 'fantasy.epic', name: 'Epic Fantasy', description: 'Sweeping quests and ancient prophecies.' },
  ],
} as const;

const basePlotPoint = {
  id: 'plot.call-to-adventure',
  plotPoint: 'Call to Adventure',
  premise: 'A hero is summoned to leave their village.',
  conflict: 'The path forward is full of unknown perils.',
  novelty: 'traditional' as const,
  stakes: 'Their homeland will fall without intervention.',
} as const;

const baseWorldSetting = {
  id: 'setting.mystic-forest',
  name: 'Mystic Forest',
  description: 'An ancient forest humming with arcane energy.',
  worldTime: 'Dusk',
  scale: 'Regional',
  worldType: 'Mythic Realm',
  placeKeywords: ['glade', 'wisps'],
  texture: ['misty'],
} as const;

const clone = <T>(value: T): T => structuredClone(value);

const assertDefined = <T>(value: T | undefined, message: string): asserts value is T => {
  if (value === undefined) {
    throw new Error(message);
  }
};

vi.mock('../bootstrapProviders.js', () => ({
  configureProviderDefaults: vi.fn(),
}));

vi.mock('@writers-block/story-prompt-generator', (): StoryPromptModule => ({
  generatePrompt: generatePromptMock,
  listGenres: listGenresMock,
  listPlotPoints: listPlotPointsMock,
  listWorldSettings: listWorldSettingsMock,
  findGenreById: findGenreByIdMock,
  findPlotPointById: findPlotPointByIdMock,
  findWorldSettingById: findWorldSettingByIdMock,
}));

const loadApp = async () => import('../server.js');

describe('api server', () => {
  beforeEach(() => {
    const genre = clone(baseGenre);
    const plotPoint = clone(basePlotPoint);
    const worldSetting = clone(baseWorldSetting);

    listGenresMock.mockReturnValue([clone(baseGenre)]);
    listPlotPointsMock.mockReturnValue([clone(basePlotPoint)]);
    listWorldSettingsMock.mockReturnValue([clone(baseWorldSetting)]);

    findGenreByIdMock.mockImplementation((id) => (id === genre.id ? clone(genre) : undefined));
    findPlotPointByIdMock.mockImplementation((id) => (id === plotPoint.id ? clone(plotPoint) : undefined));
    findWorldSettingByIdMock.mockImplementation((id) => (id === worldSetting.id ? clone(worldSetting) : undefined));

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

  it('generates a prompt when ids are valid', async () => {
    const { app } = await loadApp();

    const response = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        subgenreId: baseGenre.subgenres?.[0]?.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
        creativity: 'balanced',
        perspective: 'third',
        includeHint: true,
      }),
    });

    expect(response.status).toBe(200);

    const payload = (await response.json()) as {
      prompt: Record<string, unknown>;
      genre: Record<string, unknown>;
      plotPoint: typeof basePlotPoint;
      worldSetting: typeof baseWorldSetting;
    };

    expect(generatePromptMock).toHaveBeenCalledTimes(1);
    const [generateInput] = generatePromptMock.mock.calls[0] ?? [];
    assertDefined(generateInput, 'generatePrompt should receive input');

    expect(generateInput.genre).toMatchObject({
      name: baseGenre.name,
      subgenre: baseGenre.subgenres?.[0]?.name,
    });
    expect(generateInput.plotPoint).toMatchObject({ id: basePlotPoint.id });
    expect(generateInput.setting).toMatchObject({ id: baseWorldSetting.id });
    expect(generateInput.creativity).toBe('balanced');
    expect(generateInput.perspective).toBe('third');
    expect(generateInput.includeHint).toBe(true);

    expect(payload.prompt).toEqual({
      title: 'Shadows of the Canopy',
      prompt: 'Write about a young mage charting the glowing forest.',
      hint: 'Lean into sensory details that highlight the mystery.',
    });
    expect(payload.genre).toMatchObject({
      id: baseGenre.id,
      subgenre: {
        id: baseGenre.subgenres?.[0]?.id,
        name: baseGenre.subgenres?.[0]?.name,
        description: baseGenre.subgenres?.[0]?.description,
      },
    });
    expect(payload.plotPoint).toEqual(basePlotPoint);
    expect(payload.worldSetting).toEqual(baseWorldSetting);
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
  });

  it('returns 400 when lookups fail', async () => {
    const { app } = await loadApp();

    findGenreByIdMock.mockReturnValueOnce(undefined);
    const missingGenreResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: 'unknown',
        subgenreId: 'nope',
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

    const subgenreResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        subgenreId: 'missing-subgenre',
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
    });
    expect(subgenreResponse.status).toBe(400);
    expect(await subgenreResponse.json()).toEqual({
      error: {
        code: 'SUBGENRE_NOT_FOUND',
        message: `No subgenre found for id "missing-subgenre" in genre "${baseGenre.id}".`,
      },
    });

    findPlotPointByIdMock.mockReturnValueOnce(undefined);
    const plotPointResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        subgenreId: baseGenre.subgenres?.[0]?.id,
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

    findWorldSettingByIdMock.mockReturnValueOnce(undefined);
    const worldSettingResponse = await app.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        genreId: baseGenre.id,
        subgenreId: baseGenre.subgenres?.[0]?.id,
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
    };

    expect(generatePromptMock).toHaveBeenCalledTimes(1);
    const [randomInput] = generatePromptMock.mock.calls[0] ?? [];
    assertDefined(randomInput, 'generatePrompt should receive input');

    expect(randomInput.genre).toMatchObject({ name: baseGenre.name });
    expect(randomInput.plotPoint).toMatchObject({ id: basePlotPoint.id });
    expect(randomInput.setting).toMatchObject({ id: baseWorldSetting.id });
    expect(payload.prompt).toMatchObject({
      title: 'Shadows of the Canopy',
    });
    expect(payload.plotPoint).toEqual(basePlotPoint);
    expect(payload.worldSetting).toEqual(baseWorldSetting);
  });

  it('returns 500 when random sampling fails', async () => {
    const { app } = await loadApp();

    listGenresMock.mockReturnValueOnce([]);
    const response = await app.request('/prompt/random');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: 'PROMPT_GENERATION_FAILED',
        message: 'No genres available to sample.',
      },
    });
    expect(generatePromptMock).not.toHaveBeenCalled();
  });
});
