import { Hono } from 'hono';
import { clerkMiddleware } from '@hono/clerk-auth';
import { configureProviderDefaults } from './bootstrapProviders.js';
import { getClerkMiddlewareConfig } from './auth.js';
import { ensureCatalogsSeeded } from './catalog/service.js';
import { getGenres, getPlotPoints, getWorldSettings } from './services/catalog/routes.js';
import {
  createStorySpark,
  createRandomStorySpark,
} from './services/storySpark/routes.js';
import {
  listStorySparks,
  getStorySparkHistory,
  patchStorySparkHistory,
} from './services/storySparkHistory/routes.js';
import {
  listSessions,
  getSession,
  getLastSessionForStory,
  updateSession,
  createSessionEvaluation,
} from './services/sessions/routes.js';

export const app = new Hono();

app.get('/', (c) =>
  c.json({
    status: 'ok',
    message: 'All systems operational.',
  }),
);

configureProviderDefaults();

const clerkConfig = getClerkMiddlewareConfig();
app.use('*', clerkMiddleware(clerkConfig));

await ensureCatalogsSeeded();

// Catalog routes
app.get('/genres', getGenres);
app.get('/plot-points', getPlotPoints);
app.get('/world-settings', getWorldSettings);

// Story Spark routes
app.post('/story-sparks', createStorySpark);
app.get('/story-sparks/random', createRandomStorySpark);

// Story Spark History routes
app.get('/story-sparks', listStorySparks);
app.get('/story-sparks/:historyId', getStorySparkHistory);
app.patch('/story-sparks/:historyId', patchStorySparkHistory);

// Session routes
app.get('/sessions', listSessions);
app.get('/sessions/:sessionId', getSession);
app.get('/sessions/story/:storySparkHistoryId/last', getLastSessionForStory);
app.patch('/sessions/:sessionId', updateSession);
app.post('/sessions/:sessionId/evaluations', createSessionEvaluation);

export const config = {
  runtime: 'nodejs',
} as const;

export type App = typeof app;
export type { StorySparkRequestBody } from './storySpark/contract.js';

export type {
  StorySparkHistoryEntry,
  StorySparkHistoryListResponse,
  StorySparkHistoryUpdatePayload,
} from './storySparkHistory/types.js';

export default app;
