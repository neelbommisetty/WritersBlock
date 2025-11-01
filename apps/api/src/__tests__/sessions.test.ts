import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../server.js';
import { createClerkMocks, perform, authState } from './helpers.js';

process.env.CLERK_SECRET_KEY = 'test_secret_key';
process.env.CLERK_PUBLISHABLE_KEY = 'test_publishable_key';

createClerkMocks();

const ensureCatalogsSeededMock = vi.fn();
const saveWritingSessionMock = vi.fn();
const fetchSessionForUserMock = vi.fn();
const fetchLastSessionForStoryMock = vi.fn();
const recordWritingSessionEvaluationMock = vi.fn();
const findStorySparkHistoryForUserMock = vi.fn();
const requestNextStepsMock = vi.fn();
const requestPromptAdherenceMock = vi.fn();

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
  listStorySparkHistory: vi.fn(),
  updateStorySparkHistory: vi.fn(),
}));

vi.mock('../sessions/service.js', () => ({
  saveWritingSession: saveWritingSessionMock,
  fetchSessionForUser: fetchSessionForUserMock,
  fetchLastSessionForStory: fetchLastSessionForStoryMock,
  recordWritingSessionEvaluation: recordWritingSessionEvaluationMock,
}));

vi.mock('../storyEvaluation/service.js', () => ({
  requestNextSteps: requestNextStepsMock,
  requestPromptAdherence: requestPromptAdherenceMock,
}));

const { baseHistoryEntry, baseWritingSession, baseEvaluation } = await import('./helpers.js');

let app: App;

beforeEach(async () => {
  authState.current = {
    sessionId: 'session_123',
    userId: 'user_123',
    getToken: () => Promise.resolve('token'),
  };

  ensureCatalogsSeededMock.mockResolvedValue();
  saveWritingSessionMock.mockResolvedValue({ ...baseWritingSession });
  fetchSessionForUserMock.mockResolvedValue({ ...baseWritingSession });
  fetchLastSessionForStoryMock.mockResolvedValue({ ...baseWritingSession });
  recordWritingSessionEvaluationMock.mockResolvedValue({ ...baseEvaluation });
  findStorySparkHistoryForUserMock.mockResolvedValue(baseHistoryEntry);
  requestNextStepsMock.mockResolvedValue({
    nextSteps: { ideas: [] },
    metadata: {},
    durationMs: 150,
  });
  requestPromptAdherenceMock.mockResolvedValue({
    promptAdherenceScore: 7.5,
    breakdown: { genre: 'worksWell' },
    metadata: {},
    durationMs: 170,
  });

  const serverModule = await import('../server.js');
  app = serverModule.default;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('sessions routes', () => {
  it('gets a writing session', async () => {
    const response = await perform(app, `/sessions/${baseWritingSession.id}`);
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      session: { id: string; storySparkHistoryId: string | null };
    };
    expect(payload.session.id).toBe(baseWritingSession.id);
    expect(payload.session.storySparkHistoryId).toBe(baseHistoryEntry.id);
    expect(fetchSessionForUserMock).toHaveBeenCalledWith({
      sessionId: baseWritingSession.id,
      userId: 'user_123',
    });
  });

  it('returns 404 for non-existent session', async () => {
    fetchSessionForUserMock.mockResolvedValue(undefined);
    const response = await perform(app, '/sessions/nonexistent');
    expect(response.status).toBe(404);
  });

  it('gets last session for story', async () => {
    const response = await perform(
      app,
      `/sessions/story/${baseHistoryEntry.id}/last`,
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      session: { id: string };
    };
    expect(payload.session.id).toBe(baseWritingSession.id);
    expect(fetchLastSessionForStoryMock).toHaveBeenCalledWith({
      storySparkHistoryId: baseHistoryEntry.id,
      userId: 'user_123',
    });
  });

  it('saves a writing session', async () => {
    const response = await perform(app, `/sessions/${baseWritingSession.id}`, {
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
    const response = await perform(app, `/sessions/${baseWritingSession.id}/evaluations`, {
      method: 'POST',
      body: JSON.stringify({ includePromptAdherence: true }),
      headers: {
        'content-type': 'application/json',
      },
    });

    expect(response.status).toBe(201);
    const payload = (await response.json()) as {
      evaluation: { id: string };
    };
    expect(payload.evaluation.id).toBe(baseEvaluation.id);
    expect(recordWritingSessionEvaluationMock).toHaveBeenCalled();
  });

  it('rejects unauthenticated requests', async () => {
    authState.current = null;
    const response = await perform(app, `/sessions/${baseWritingSession.id}`);
    expect(response.status).toBe(401);
  });

  it('validates session id format', async () => {
    const response = await perform(app, '/sessions/', {
      method: 'GET',
    });
    expect(response.status).toBe(404);
  });
});

