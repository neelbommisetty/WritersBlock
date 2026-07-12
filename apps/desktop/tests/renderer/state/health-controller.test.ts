import { describe, expect, it, vi } from 'vitest';

import {
  DESKTOP_PROTOCOL_VERSION,
  type DesktopApi,
  type HealthResult,
  type LifecycleStatusEvent,
} from '../../../src/contracts/desktop-api.js';
import { createHealthController } from '../../../src/renderer/state/health-controller.js';
import {
  INITIAL_WORKSPACE_STATE,
  workspaceReducer,
} from '../../../src/renderer/state/workspace-state.js';

interface Deferred<T> {
  readonly promise: Promise<T>;
  reject(reason?: unknown): void;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolvePromise!: (value: T) => void;
  let rejectPromise!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return { promise, reject: rejectPromise, resolve: resolvePromise };
}

function success(requestId: string, appVersion: string): HealthResult {
  return {
    ok: true,
    value: {
      appVersion,
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      requestId,
      status: 'ok',
    },
  };
}

function createHarness(): {
  api: Pick<DesktopApi, 'health' | 'onLifecycleStatus'>;
  emitLifecycle(event: LifecycleStatusEvent): void;
  health: ReturnType<typeof vi.fn<DesktopApi['health']>>;
  onLifecycleStatus: ReturnType<typeof vi.fn<DesktopApi['onLifecycleStatus']>>;
  unsubscribe: ReturnType<typeof vi.fn>;
} {
  let listener: ((event: LifecycleStatusEvent) => void) | null = null;
  const unsubscribe = vi.fn(() => {
    listener = null;
  });
  const health = vi.fn<DesktopApi['health']>();
  const onLifecycleStatus = vi.fn<DesktopApi['onLifecycleStatus']>((candidate) => {
    listener = candidate;
    return unsubscribe;
  });
  return {
    api: { health, onLifecycleStatus },
    emitLifecycle(event) {
      listener?.(event);
    },
    health,
    onLifecycleStatus,
    unsubscribe,
  };
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('health controller', () => {
  it('checks immediately with browser-generated request IDs and reports healthy', async () => {
    const harness = createHarness();
    const randomUUID = vi
      .spyOn(globalThis.crypto, 'randomUUID')
      .mockReturnValue('00000000-0000-4000-8000-000000000001');
    harness.health.mockImplementation((request) =>
      Promise.resolve(success(request.requestId, '1.0.0')),
    );
    let state = INITIAL_WORKSPACE_STATE;
    const controller = createHealthController({
      api: harness.api,
      dispatch: (action) => {
        state = workspaceReducer(state, action);
      },
    });

    const stop = controller.start();
    await flushPromises();

    expect(harness.onLifecycleStatus).toHaveBeenCalledOnce();
    expect(randomUUID).toHaveBeenCalledOnce();
    expect(harness.health).toHaveBeenCalledWith({
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      requestId: '00000000-0000-4000-8000-000000000001',
    });
    expect(state.health).toEqual({ appVersion: '1.0.0', requestToken: 1, status: 'healthy' });
    stop();
    randomUUID.mockRestore();
  });

  it('ignores an older result when lifecycle readiness starts a newer check', async () => {
    const harness = createHarness();
    const first = deferred<HealthResult>();
    const second = deferred<HealthResult>();
    harness.health.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    let state = INITIAL_WORKSPACE_STATE;
    let nextId = 0;
    const controller = createHealthController({
      api: harness.api,
      createRequestId: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`,
      dispatch: (action) => {
        state = workspaceReducer(state, action);
      },
    });
    controller.start();
    harness.emitLifecycle({ occurredAt: 1, protocolVersion: 1, status: 'ready' });

    const secondRequestId = harness.health.mock.calls[1]?.[0].requestId;
    if (secondRequestId === undefined) throw new Error('Expected second health request');
    second.resolve(success(secondRequestId, 'new'));
    await flushPromises();
    const firstRequestId = harness.health.mock.calls[0]?.[0].requestId;
    if (firstRequestId === undefined) throw new Error('Expected first health request');
    first.resolve(success(firstRequestId, 'stale'));
    await flushPromises();

    expect(state.health).toEqual({ appVersion: 'new', requestToken: 2, status: 'healthy' });
  });

  it('maps safe health failures and unexpected rejection to unavailable', async () => {
    const harness = createHarness();
    harness.health
      .mockResolvedValueOnce({
        error: { code: 'INTERNAL_ERROR', message: 'Safe failure.' },
        ok: false,
      })
      .mockRejectedValueOnce(new Error('raw transport secret'));
    let state = INITIAL_WORKSPACE_STATE;
    const controller = createHealthController({
      api: harness.api,
      createRequestId: () => '00000000-0000-4000-8000-000000000001',
      dispatch: (action) => {
        state = workspaceReducer(state, action);
      },
    });
    controller.start();
    await flushPromises();
    expect(state.health).toMatchObject({ reason: 'INTERNAL_ERROR', status: 'unavailable' });

    await controller.checkHealth();
    expect(state.health).toEqual({
      reason: 'UNEXPECTED_FAILURE',
      requestToken: 2,
      status: 'unavailable',
    });
    expect(JSON.stringify(state)).not.toContain('raw transport secret');
  });

  it('invalidates pending work on closing and ignores its later completion', async () => {
    const harness = createHarness();
    const pending = deferred<HealthResult>();
    harness.health.mockReturnValue(pending.promise);
    let state = INITIAL_WORKSPACE_STATE;
    const controller = createHealthController({
      api: harness.api,
      createRequestId: () => '00000000-0000-4000-8000-000000000001',
      dispatch: (action) => {
        state = workspaceReducer(state, action);
      },
    });
    controller.start();
    harness.emitLifecycle({ occurredAt: 2, protocolVersion: 1, status: 'closing' });
    pending.resolve(success('00000000-0000-4000-8000-000000000001', 'stale'));
    await flushPromises();

    expect(state.health).toEqual({
      reason: 'LIFECYCLE_CLOSING',
      requestToken: 2,
      status: 'unavailable',
    });
  });

  it('unsubscribes exactly once and suppresses completion after stop', async () => {
    const harness = createHarness();
    const pending = deferred<HealthResult>();
    harness.health.mockReturnValue(pending.promise);
    let state = INITIAL_WORKSPACE_STATE;
    const controller = createHealthController({
      api: harness.api,
      createRequestId: () => '00000000-0000-4000-8000-000000000001',
      dispatch: (action) => {
        state = workspaceReducer(state, action);
      },
    });
    const stop = controller.start();
    const duplicateStop = controller.start();
    stop();
    stop();
    duplicateStop();

    expect(harness.unsubscribe).toHaveBeenCalledOnce();
    const stateAtStop = state;
    pending.resolve(success('00000000-0000-4000-8000-000000000001', 'late'));
    await flushPromises();
    expect(state).toBe(stateAtStop);
  });

  it('can restart after effect cleanup without retaining the old subscription', async () => {
    const harness = createHarness();
    harness.health.mockImplementation((request) =>
      Promise.resolve(success(request.requestId, 'ok')),
    );
    let state = INITIAL_WORKSPACE_STATE;
    const controller = createHealthController({
      api: harness.api,
      createRequestId: () => '00000000-0000-4000-8000-000000000001',
      dispatch: (action) => {
        state = workspaceReducer(state, action);
      },
    });

    controller.start()();
    const stopAgain = controller.start();
    await flushPromises();
    stopAgain();

    expect(harness.onLifecycleStatus).toHaveBeenCalledTimes(2);
    expect(harness.unsubscribe).toHaveBeenCalledTimes(2);
    expect(state.health.requestToken).toBe(2);
  });
});
