import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { App } from '../server.js';

type MockSession = {
  sessionId: string;
  userId: string;
  getToken: () => Promise<string>;
};

process.env.CLERK_SECRET_KEY = 'test_secret_key';
process.env.CLERK_PUBLISHABLE_KEY = 'test_publishable_key';

const authState = vi.hoisted(() => ({
  current: null as MockSession | null,
}));

vi.mock('@hono/clerk-auth', () => ({
  clerkMiddleware: () =>
    async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
      c.set('clerkAuth', () => authState.current);
      await next();
    },
  getAuth: (c: { get: (key: string) => unknown }) => {
    const authFn = c.get('clerkAuth');
    return typeof authFn === 'function' ? (authFn as () => MockSession | null)() : null;
  },
}));

const generateStorySparkMock = vi.fn();
const ensureCatalogsSeededMock = vi.fn();
const listGenresMock = vi.fn();
const listPlotPointsMock = vi.fn();
const listWorldSettingsMock = vi.fn();
const findGenreByIdMock = vi.fn();
const findPlotPointByIdMock = vi.fn();
const findWorldSettingByIdMock = vi.fn();
const createStorySparkHistoryMock = vi.fn();
const listStorySparkHistoryMock = vi.fn();
const updateStorySparkHistoryMock = vi.fn();
const findStorySparkHistoryForUserMock = vi.fn();
const saveWritingSessionMock = vi.fn();
const fetchSessionForUserMock = vi.fn();
const recordWritingSessionEvaluationMock = vi.fn();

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
  listStorySparkHistory: listStorySparkHistoryMock,
  updateStorySparkHistory: updateStorySparkHistoryMock,
  findStorySparkHistoryForUser: findStorySparkHistoryForUserMock,
}));

vi.mock('../sessions/service.js', () => ({
  saveWritingSession: saveWritingSessionMock,
  fetchSessionForUser: fetchSessionForUserMock,
  recordWritingSessionEvaluation: recordWritingSessionEvaluationMock,
}));

vi.mock('@writers-block/story-spark-generator', () => ({
  generateStorySpark: generateStorySparkMock,
}));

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

const baseStorySpark = {
  title: 'Shadows of the Canopy',
  spark: 'Write about a young mage charting the glowing forest.',
  hint: 'Lean into sensory details that highlight the mystery.',
} as const;

const baseHistoryEntry = {
  id: 'history_123',
  isFavorite: false,
  includeHint: true,
  createdAt: new Date('2024-01-01T00:00:00.000Z').toISOString(),
  updatedAt: new Date('2024-01-01T00:00:00.000Z').toISOString(),
  spark: baseStorySpark,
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

const baseWritingSession = {
  id: 'session_123',
  clerkUserId: 'user_123',
  storySparkHistoryId: baseHistoryEntry.id,
  status: 'IN_PROGRESS' as const,
  includePromptAdherence: true,
  content: { type: 'doc', content: [] },
  contentText: 'The mage ventures deeper into the glowing woods.',
  currentEvaluationId: null as string | null,
  createdAt: new Date('2024-01-02T00:00:00.000Z'),
  updatedAt: new Date('2024-01-02T00:00:00.000Z'),
  currentEvaluation: null,
} as const;

const baseEvaluation = {
  id: 'evaluation_123',
  sessionId: baseWritingSession.id,
  includePromptAdherence: true,
  promptAdherenceScore: 7.5,
  breakdown: { genre: 'worksWell' },
  nextSteps: { ideas: [] },
  metadata: {},
  durationMs: 320,
  errorCode: null as string | null,
  evaluatedAt: new Date('2024-01-03T00:00:00.000Z'),
} as const;

let app: App;

const perform = (path: string, init?: RequestInit) =>
  app.fetch(new Request(`http://localhost${path}`, init));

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
  listStorySparkHistoryMock.mockResolvedValue([baseHistoryEntry]);
  updateStorySparkHistoryMock.mockResolvedValue(baseHistoryEntry);
  findStorySparkHistoryForUserMock.mockResolvedValue(baseHistoryEntry);
  saveWritingSessionMock.mockResolvedValue({ ...baseWritingSession });
  fetchSessionForUserMock.mockResolvedValue({ ...baseWritingSession });
  recordWritingSessionEvaluationMock.mockResolvedValue({ ...baseEvaluation });

  const serverModule = await import('../server.js');
  app = serverModule.default;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('story spark routes', () => {
  it('creates a story spark', async () => {
    const response = await perform('/story-sparks', {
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
    const response = await perform('/story-sparks/random');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { history: typeof baseHistoryEntry };
    expect(payload.history).toEqual(baseHistoryEntry);
  });

  it('lists story spark history', async () => {
    const response = await perform('/story-sparks');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      total: number;
      storySparks: typeof baseHistoryEntry[];
    };
    expect(payload.total).toBe(1);
    expect(payload.storySparks).toEqual([baseHistoryEntry]);
  });

  it('updates story spark history', async () => {
    const response = await perform(`/story-sparks/${baseHistoryEntry.id}`, {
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
});

describe('sessions routes', () => {
  it('saves a writing session', async () => {
    const response = await perform(`/sessions/${baseWritingSession.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        storySparkHistoryId: baseHistoryEntry.id,
        content: { type: 'doc', content: [] },
      }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      session: { storySparkHistoryId: string | null };
    };
    expect(payload.session.storySparkHistoryId).toBe(baseHistoryEntry.id);
    expect(saveWritingSessionMock).toHaveBeenCalled();
  });

  it('records a writing session evaluation', async () => {
    fetchSessionForUserMock.mockResolvedValueOnce({ ...baseWritingSession });
    const response = await perform(`/sessions/${baseWritingSession.id}/evaluations`, {
      method: 'POST',
      body: JSON.stringify({ includePromptAdherence: true }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(201);
    const payload = (await response.json()) as {
      evaluation: typeof baseEvaluation;
    };
    expect(payload.evaluation.id).toBe(baseEvaluation.id);
    expect(recordWritingSessionEvaluationMock).toHaveBeenCalled();
  });
});
