import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../server.js';
import { createClerkMocks, perform } from './helpers.js';

process.env.CLERK_SECRET_KEY = 'test_secret_key';
process.env.CLERK_PUBLISHABLE_KEY = 'test_publishable_key';

createClerkMocks();

const ensureCatalogsSeededMock = vi.fn();
const listGenresMock = vi.fn();
const listPlotPointsMock = vi.fn();
const listWorldSettingsMock = vi.fn();

vi.mock('../catalog/service.js', () => ({
  ensureCatalogsSeeded: ensureCatalogsSeededMock,
  listGenres: listGenresMock,
  listPlotPoints: listPlotPointsMock,
  listWorldSettings: listWorldSettingsMock,
  findGenreById: vi.fn(),
  findPlotPointById: vi.fn(),
  findWorldSettingById: vi.fn(),
}));

const { baseGenre, basePlotPoint, baseWorldSetting } = await import('./helpers.js');

let app: App;

beforeEach(async () => {
  ensureCatalogsSeededMock.mockResolvedValue();
  listGenresMock.mockResolvedValue([baseGenre]);
  listPlotPointsMock.mockResolvedValue([basePlotPoint]);
  listWorldSettingsMock.mockResolvedValue([baseWorldSetting]);

  const serverModule = await import('../server.js');
  app = serverModule.default;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('catalog routes', () => {
  it('lists genres', async () => {
    const response = await perform(app, '/genres');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { genres: typeof baseGenre[] };
    expect(payload.genres).toEqual([baseGenre]);
    expect(listGenresMock).toHaveBeenCalled();
  });

  it('lists plot points', async () => {
    const response = await perform(app, '/plot-points');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { plotPoints: typeof basePlotPoint[] };
    expect(payload.plotPoints).toEqual([basePlotPoint]);
    expect(listPlotPointsMock).toHaveBeenCalled();
  });

  it('lists world settings', async () => {
    const response = await perform(app, '/world-settings');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { worldSettings: typeof baseWorldSetting[] };
    expect(payload.worldSettings).toEqual([baseWorldSetting]);
    expect(listWorldSettingsMock).toHaveBeenCalled();
  });
});

