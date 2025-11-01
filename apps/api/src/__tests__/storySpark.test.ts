import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../server.js';
import { createClerkMocks, perform, authState } from './helpers.js';

process.env.CLERK_SECRET_KEY = 'test_secret_key';
process.env.CLERK_PUBLISHABLE_KEY = 'test_publishable_key';

createClerkMocks();

const generateStorySparkMock = vi.fn();
const ensureCatalogsSeededMock = vi.fn();
const listGenresMock = vi.fn();
const listPlotPointsMock = vi.fn();
const listWorldSettingsMock = vi.fn();
const findGenreByIdMock = vi.fn();
const findPlotPointByIdMock = vi.fn();
const findWorldSettingByIdMock = vi.fn();
const createStorySparkHistoryMock = vi.fn();

vi.mock('../catalog/service.js', () => ({
  ensureCatalogsSeeded: ensureCatalogsSeededMock,
  listGenres: listGenresMock,
  listPlotPoints: listPlotPointsMock,
  listWorldSettings: listWorldSettingsMock,
  findGenreById: findGenreByIdMock,
  findPlotPointById: findPlotPointByIdMock,
  findWorldSettingById: findWorldSettingByIdMock,
}));

vi.mock('../storySparkHistory/service.js', () => ({
  createStorySparkHistory: createStorySparkHistoryMock,
  findStorySparkHistoryForUser: vi.fn(),
  listStorySparkHistory: vi.fn(),
  updateStorySparkHistory: vi.fn(),
}));

vi.mock('@writers-block/story-spark-generator', () => ({
  generateStorySpark: generateStorySparkMock,
}));

const { baseGenre, basePlotPoint, baseWorldSetting, baseStorySpark, baseHistoryEntry } =
  await import('./helpers.js');

let app: App;

beforeEach(async () => {
  authState.current = {
    sessionId: 'session_123',
    userId: 'user_123',
    getToken: () => Promise.resolve('token'),
  };

  generateStorySparkMock.mockResolvedValue(baseStorySpark);
  ensureCatalogsSeededMock.mockResolvedValue();
  listGenresMock.mockResolvedValue([baseGenre]);
  listPlotPointsMock.mockResolvedValue([basePlotPoint]);
  listWorldSettingsMock.mockResolvedValue([baseWorldSetting]);
  findGenreByIdMock.mockResolvedValue(baseGenre);
  findPlotPointByIdMock.mockResolvedValue(basePlotPoint);
  findWorldSettingByIdMock.mockResolvedValue(baseWorldSetting);
  createStorySparkHistoryMock.mockResolvedValue(baseHistoryEntry);

  const serverModule = await import('../server.js');
  app = serverModule.default;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('story spark routes', () => {
  it('creates a story spark', async () => {
    const response = await perform(app, '/story-sparks', {
      method: 'POST',
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { history: typeof baseHistoryEntry };
    expect(payload.history).toEqual(baseHistoryEntry);
    expect(generateStorySparkMock).toHaveBeenCalled();
    expect(createStorySparkHistoryMock).toHaveBeenCalled();
  });

  it('returns random story spark', async () => {
    const response = await perform(app, '/story-sparks/random');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { history: typeof baseHistoryEntry };
    expect(payload.history).toEqual(baseHistoryEntry);
    expect(generateStorySparkMock).toHaveBeenCalled();
    expect(createStorySparkHistoryMock).toHaveBeenCalled();
  });

  it('rejects unauthenticated requests', async () => {
    authState.current = null;
    const response = await perform(app, '/story-sparks', {
      method: 'POST',
      body: JSON.stringify({
        genreId: baseGenre.id,
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(401);
  });

  it('validates request body', async () => {
    const response = await perform(app, '/story-sparks', {
      method: 'POST',
      body: JSON.stringify({
        genreId: '',
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(400);
  });

  it('handles missing genre', async () => {
    findGenreByIdMock.mockResolvedValue(undefined);
    const response = await perform(app, '/story-sparks', {
      method: 'POST',
      body: JSON.stringify({
        genreId: 'nonexistent',
        plotPointId: basePlotPoint.id,
        worldSettingId: baseWorldSetting.id,
      }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error: { code: string } };
    expect(payload.error.code).toBe('GENRE_NOT_FOUND');
  });
});

