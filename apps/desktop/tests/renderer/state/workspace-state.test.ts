import { describe, expect, it } from 'vitest';

import {
  INITIAL_WORKSPACE_STATE,
  WORKSPACE_SPACES,
  workspaceReducer,
  type WorkspaceAction,
  type WorkspaceState,
} from '../../../src/renderer/state/workspace-state.js';

function reduce(state: WorkspaceState, ...actions: WorkspaceAction[]): WorkspaceState {
  return actions.reduce(workspaceReducer, state);
}

describe('workspace reducer', () => {
  it('starts in Project with an idle desktop health state', () => {
    expect(INITIAL_WORKSPACE_STATE).toEqual({
      health: { requestToken: 0, status: 'idle' },
      selectedSpace: 'project',
    });
    expect(WORKSPACE_SPACES).toEqual(['project', 'work', 'collaboration']);
  });

  it('keeps one stable selected space across unrelated health transitions', () => {
    const selected = workspaceReducer(INITIAL_WORKSPACE_STATE, {
      space: 'collaboration',
      type: 'space-selected',
    });
    const checking = workspaceReducer(selected, {
      requestToken: 1,
      type: 'health-check-started',
    });
    const healthy = workspaceReducer(checking, {
      appVersion: '0.1.0',
      requestToken: 1,
      type: 'health-check-succeeded',
    });

    expect(checking.selectedSpace).toBe('collaboration');
    expect(healthy.selectedSpace).toBe('collaboration');
    expect(workspaceReducer(healthy, { space: 'collaboration', type: 'space-selected' })).toBe(
      healthy,
    );
  });

  it('accepts only monotonically newer check tokens', () => {
    const checkingTwo = reduce(
      INITIAL_WORKSPACE_STATE,
      { requestToken: 1, type: 'health-check-started' },
      { requestToken: 2, type: 'health-check-started' },
    );

    expect(workspaceReducer(checkingTwo, { requestToken: 2, type: 'health-check-started' })).toBe(
      checkingTwo,
    );
    expect(workspaceReducer(checkingTwo, { requestToken: 1, type: 'health-check-started' })).toBe(
      checkingTwo,
    );
    expect(
      workspaceReducer(checkingTwo, {
        requestToken: Number.MAX_SAFE_INTEGER + 1,
        type: 'health-check-started',
      }),
    ).toBe(checkingTwo);
  });

  it('ignores stale asynchronous results after a newer check starts', () => {
    const state = reduce(
      INITIAL_WORKSPACE_STATE,
      { requestToken: 1, type: 'health-check-started' },
      { requestToken: 2, type: 'health-check-started' },
      { appVersion: 'stale', requestToken: 1, type: 'health-check-succeeded' },
      { reason: 'INTERNAL_ERROR', requestToken: 1, type: 'health-check-failed' },
    );

    expect(state.health).toEqual({ requestToken: 2, status: 'checking' });
    expect(
      workspaceReducer(state, {
        appVersion: '0.2.0',
        requestToken: 2,
        type: 'health-check-succeeded',
      }).health,
    ).toEqual({ appVersion: '0.2.0', requestToken: 2, status: 'healthy' });
  });

  it('invalidates an outstanding check with a newer lifecycle token', () => {
    const unavailable = reduce(
      INITIAL_WORKSPACE_STATE,
      { requestToken: 1, type: 'health-check-started' },
      {
        reason: 'LIFECYCLE_CLOSING',
        requestToken: 2,
        type: 'health-invalidated',
      },
      { appVersion: 'stale', requestToken: 1, type: 'health-check-succeeded' },
    );

    expect(unavailable.health).toEqual({
      reason: 'LIFECYCLE_CLOSING',
      requestToken: 2,
      status: 'unavailable',
    });
  });
});
