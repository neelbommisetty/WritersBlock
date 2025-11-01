import { vi } from 'vitest';
import type { App } from '../server.js';

type MockSession = {
  sessionId: string;
  userId: string;
  getToken: () => Promise<string>;
};

export const authState = vi.hoisted(() => ({
  current: null as MockSession | null,
}));

export const createClerkMocks = () => {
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
};

export const baseGenre = {
  id: 'fantasy.epic',
  name: 'Epic Fantasy',
  description: 'Sweeping quests and ancient prophecies.',
} as const;

export const basePlotPoint = {
  id: 'plot.call-to-adventure',
  plotPoint: 'Call to Adventure',
  premise: 'A hero is summoned to leave their village.',
  conflict: 'The path forward is full of unknown perils.',
  novelty: 'traditional' as const,
} as const;

export const baseWorldSetting = {
  id: 'setting.mystic-forest',
  name: 'Mystic Forest',
  description: 'An ancient forest humming with arcane energy.',
  worldTime: 'Dusk',
  scale: 'Regional',
  worldType: 'Mythic Realm',
  novelty: 'traditional' as const,
} as const;

export const baseStorySpark = {
  title: 'Shadows of the Canopy',
  spark: 'Write about a young mage charting the glowing forest.',
  hint: 'Lean into sensory details that highlight the mystery.',
} as const;

export const baseHistoryEntry = {
  id: 'history_123',
  isFavorite: false,
  includeHint: true,
  createdAt: new Date('2024-01-01T00:00:00.000Z').toISOString(),
  updatedAt: new Date('2024-01-01T00:00:00.000Z').toISOString(),
  storySpark: baseStorySpark,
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

export const baseWritingSession = {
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

export const baseEvaluation = {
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

export const perform = (app: App, path: string, init?: RequestInit) =>
  app.fetch(new Request(`http://localhost${path}`, init));

