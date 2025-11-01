import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../server.js';
import { createClerkMocks, perform, authState } from './helpers.js';

process.env.CLERK_SECRET_KEY = 'test_secret_key';
process.env.CLERK_PUBLISHABLE_KEY = 'test_publishable_key';

createClerkMocks();

const ensureCatalogsSeededMock = vi.fn();
const listStorySparkHistoryMock = vi.fn();
const updateStorySparkHistoryMock = vi.fn();
const findStorySparkHistoryForUserMock = vi.fn();

vi.mock('../catalog/service.js', () => ({
  ensureCatalogsSeeded: ensureCatalogsSeededMock,
  listGenres: vi.fn(),
  listPlotPoints: vi.fn(),
  listWorldSettings: vi.fn(),
  findGenreById: vi.fn(),
  findPlotPointById: vi.fn(),
  findWorldSettingById: vi.fn(),
}));

vi.mock('../storySparkHistory/service.js', () => ({
  createStorySparkHistory: vi.fn(),
  findStorySparkHistoryForUser: findStorySparkHistoryForUserMock,
  listStorySparkHistory: listStorySparkHistoryMock,
  updateStorySparkHistory: updateStorySparkHistoryMock,
}));

const { baseHistoryEntry } = await import('./helpers.js');

let app: App;

beforeEach(async () => {
  authState.current = {
    sessionId: 'session_123',
    userId: 'user_123',
    getToken: () => Promise.resolve('token'),
  };

  ensureCatalogsSeededMock.mockResolvedValue();
  listStorySparkHistoryMock.mockResolvedValue([baseHistoryEntry]);
  updateStorySparkHistoryMock.mockResolvedValue(baseHistoryEntry);
  findStorySparkHistoryForUserMock.mockResolvedValue(baseHistoryEntry);

  const serverModule = await import('../server.js');
  app = serverModule.default;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('story spark history routes', () => {
  it('lists story spark history', async () => {
    const response = await perform(app, '/story-sparks');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      total: number;
      storySparks: typeof baseHistoryEntry[];
    };
    expect(payload.total).toBe(1);
    expect(payload.storySparks).toEqual([baseHistoryEntry]);
    expect(listStorySparkHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      filters: {},
    });
  });

  it('filters story spark history by favorite', async () => {
    const response = await perform(app, '/story-sparks?favorite=true');
    expect(response.status).toBe(200);
    expect(listStorySparkHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      filters: { favorite: true },
    });
  });

  it('filters story spark history by genre', async () => {
    const response = await perform(app, '/story-sparks?genreId=fantasy.epic');
    expect(response.status).toBe(200);
    expect(listStorySparkHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      filters: { genreId: 'fantasy.epic' },
    });
  });

  it('gets a story spark history entry', async () => {
    const response = await perform(app, `/story-sparks/${baseHistoryEntry.id}`);
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { storySpark: typeof baseHistoryEntry };
    expect(payload.storySpark).toEqual(baseHistoryEntry);
    expect(findStorySparkHistoryForUserMock).toHaveBeenCalledWith({
      userId: 'user_123',
      storySparkHistoryId: baseHistoryEntry.id,
    });
  });

  it('returns 404 for non-existent history entry', async () => {
    findStorySparkHistoryForUserMock.mockResolvedValue(undefined);
    const response = await perform(app, '/story-sparks/nonexistent');
    expect(response.status).toBe(404);
  });

  it('updates story spark history', async () => {
    const response = await perform(app, `/story-sparks/${baseHistoryEntry.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isFavorite: true }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { storySpark: typeof baseHistoryEntry };
    expect(payload.storySpark).toEqual(baseHistoryEntry);
    expect(updateStorySparkHistoryMock).toHaveBeenCalledWith({
      userId: 'user_123',
      storySparkHistoryId: baseHistoryEntry.id,
      updates: { isFavorite: true },
    });
  });

  it('rejects unauthenticated requests', async () => {
    authState.current = null;
    const response = await perform(app, '/story-sparks');
    expect(response.status).toBe(401);
  });

  it('validates update payload', async () => {
    const response = await perform(app, `/story-sparks/${baseHistoryEntry.id}`, {
      method: 'PATCH',
      body: JSON.stringify({}),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(400);
  });
});

