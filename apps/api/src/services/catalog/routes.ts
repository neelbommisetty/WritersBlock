import type { Context } from 'hono';
import { listGenres, listPlotPoints, listWorldSettings } from '../../catalog/service.js';

export const getGenres = async (c: Context) => {
  return c.json({ genres: await listGenres() });
};

export const getPlotPoints = async (c: Context) => {
  return c.json({ plotPoints: await listPlotPoints() });
};

export const getWorldSettings = async (c: Context) => {
  return c.json({ worldSettings: await listWorldSettings() });
};

