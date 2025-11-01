import { createLogger } from '@writers-block/logger';
import type { Context } from 'hono';
import { listGenres, listPlotPoints, listWorldSettings } from '../../catalog/service.js';

const logger = createLogger('api:catalog');

export const getGenres = async (c: Context) => {
  const start = Date.now();
  logger.info('GET /genres - Request received');

  try {
    const genres = await listGenres();
    const durationMs = Date.now() - start;
    logger.info('GET /genres - Request succeeded', { durationMs, count: genres.length });
    return c.json({ genres });
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /genres - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

export const getPlotPoints = async (c: Context) => {
  const start = Date.now();
  logger.info('GET /plot-points - Request received');

  try {
    const plotPoints = await listPlotPoints();
    const durationMs = Date.now() - start;
    logger.info('GET /plot-points - Request succeeded', { durationMs, count: plotPoints.length });
    return c.json({ plotPoints });
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /plot-points - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

export const getWorldSettings = async (c: Context) => {
  const start = Date.now();
  logger.info('GET /world-settings - Request received');

  try {
    const worldSettings = await listWorldSettings();
    const durationMs = Date.now() - start;
    logger.info('GET /world-settings - Request succeeded', {
      durationMs,
      count: worldSettings.length,
    });
    return c.json({ worldSettings });
  } catch (error) {
    const durationMs = Date.now() - start;
    logger.error('GET /world-settings - Request failed', {
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};
