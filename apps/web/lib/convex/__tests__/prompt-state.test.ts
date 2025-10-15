import { describe, expect, it } from 'vitest';

import type { PromptStateSnapshot } from '../types';
import { interpretPromptState } from '../prompt-state';

const buildState = (): PromptStateSnapshot => ({
  selection: {
    genreId: 'genre-1',
    plotPointId: 'plot-1',
    worldSettingId: 'world-1',
  },
  lastRequest: {
    genreId: 'genre-1',
    plotPointId: 'plot-1',
    worldSettingId: 'world-1',
  },
  lastResult: null,
});

describe('interpretPromptState', () => {
  it('marks the query as loading when the snapshot is undefined', () => {
    const result = interpretPromptState(undefined);

    expect(result.isLoading).toBe(true);
    expect(result.isAuthenticated).toBe(false);
    expect(result.state).toBeNull();
  });

  it('marks unauthenticated state when Convex returns null', () => {
    const result = interpretPromptState(null);

    expect(result.isLoading).toBe(false);
    expect(result.isAuthenticated).toBe(false);
    expect(result.state).toBeNull();
  });

  it('exposes the snapshot and authenticated flag when data exists', () => {
    const snapshot = buildState();
    const result = interpretPromptState(snapshot);

    expect(result.isLoading).toBe(false);
    expect(result.isAuthenticated).toBe(true);
    expect(result.state).toEqual(snapshot);
  });
});
