import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../server.js';
import { createClerkMocks, perform } from './helpers.js';

process.env.CLERK_SECRET_KEY = 'test_secret_key';
process.env.CLERK_PUBLISHABLE_KEY = 'test_publishable_key';

createClerkMocks();

const ensureCatalogsSeededMock = vi.fn();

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
  findStorySparkHistoryForUser: vi.fn(),
  listStorySparkHistory: vi.fn(),
  updateStorySparkHistory: vi.fn(),
}));

vi.mock('../sessions/service.js', () => ({
  saveWritingSession: vi.fn(),
  fetchSessionForUser: vi.fn(),
  fetchLastSessionForStory: vi.fn(),
  recordWritingSessionEvaluation: vi.fn(),
}));

vi.mock('@writers-block/story-spark-generator', () => ({
  generateStorySpark: vi.fn(),
}));

let app: App;

beforeEach(async () => {
  ensureCatalogsSeededMock.mockResolvedValue();

  const serverModule = await import('../server.js');
  app = serverModule.default;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('server health check', () => {
  it('responds to root endpoint', async () => {
    const response = await perform(app, '/');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { status: string; message: string };
    expect(payload.status).toBe('ok');
    expect(payload.message).toBe('All systems operational.');
  });
});
