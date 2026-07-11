import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  DESKTOP_CHANNELS,
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
} from '../../src/contracts/desktop-api.js';
import type { ApplicationService } from '../../src/main/application-service.js';
import { registerApplicationIpc, type IpcInvokeEventLike } from '../../src/main/application-ipc.js';
import { createDesktopBridge, type IpcRendererLike } from '../../src/preload/desktop-bridge.js';

type Listener = (event: unknown, payload: unknown) => void;

class FakeRenderer implements IpcRendererLike {
  readonly invoke = vi.fn<(channel: string, input: unknown) => Promise<unknown>>();
  readonly listeners = new Map<string, Set<Listener>>();
  readonly removeListener = vi.fn((channel: string, listener: Listener) => {
    this.listeners.get(channel)?.delete(listener);
  });

  on(channel: string, listener: Listener): void {
    const listeners = this.listeners.get(channel) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(channel, listeners);
  }

  emit(channel: string, payload: unknown): void {
    for (const listener of this.listeners.get(channel) ?? []) listener({}, payload);
  }
}

const validRequest = (): HealthRequest => ({
  protocolVersion: DESKTOP_PROTOCOL_VERSION,
  requestId: randomUUID(),
});

const validResult = (request: HealthRequest) => ({
  ok: true as const,
  value: {
    appVersion: '0.1.0',
    protocolVersion: DESKTOP_PROTOCOL_VERSION,
    requestId: request.requestId,
    status: 'ok' as const,
  },
});

describe('preload desktop bridge', () => {
  it('exposes only named frozen methods and validates a successful response', async () => {
    const ipc = new FakeRenderer();
    const request = validRequest();
    ipc.invoke.mockResolvedValue(validResult(request));
    const bridge = createDesktopBridge(ipc);

    expect(Object.keys(bridge).sort()).toEqual(['health', 'onLifecycleStatus']);
    expect(Object.isFrozen(bridge)).toBe(true);
    await expect(bridge.health(request)).resolves.toEqual(validResult(request));
    expect(ipc.invoke).toHaveBeenCalledWith(DESKTOP_CHANNELS.health, request);
  });

  it('does not invoke for invalid input and converts malformed or rejected responses', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const invalid = { ...validRequest(), unexpected: true } as HealthRequest;
    await expect(bridge.health(invalid)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_REQUEST' },
    });
    expect(ipc.invoke).not.toHaveBeenCalled();

    const request = validRequest();
    ipc.invoke.mockResolvedValueOnce({ raw: new Error('secret') });
    await expect(bridge.health(request)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_RESPONSE' },
    });

    ipc.invoke.mockRejectedValueOnce(new Error('native transport secret'));
    const failed = await bridge.health(request);
    expect(failed).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
    expect(JSON.stringify(failed)).not.toContain('native transport secret');
  });

  it('rejects schema-valid results correlated to another request', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const request = validRequest();
    ipc.invoke.mockResolvedValueOnce(validResult(validRequest())).mockResolvedValueOnce({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'A safe message.',
        requestId: validRequest().requestId,
      },
      ok: false,
    });

    await expect(bridge.health(request)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
    });
    await expect(bridge.health(request)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
    });
  });

  it('validates events and unsubscribes exact listener wrappers idempotently', () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = bridge.onLifecycleStatus(first);
    bridge.onLifecycleStatus(second);

    ipc.emit(DESKTOP_CHANNELS.lifecycleStatus, { occurredAt: -1, protocolVersion: 1, status: 'x' });
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    const event = {
      occurredAt: 1_700_000_000_000,
      protocolVersion: 1 as const,
      status: 'ready' as const,
    };
    ipc.emit(DESKTOP_CHANNELS.lifecycleStatus, event);
    expect(first).toHaveBeenCalledWith(event);
    expect(second).toHaveBeenCalledWith(event);

    const firstWrapper = [...(ipc.listeners.get(DESKTOP_CHANNELS.lifecycleStatus) ?? [])][0];
    unsubscribeFirst();
    unsubscribeFirst();
    expect(ipc.removeListener).toHaveBeenCalledOnce();
    expect(ipc.removeListener).toHaveBeenCalledWith(DESKTOP_CHANNELS.lifecycleStatus, firstWrapper);
    expect(ipc.listeners.get(DESKTOP_CHANNELS.lifecycleStatus)).toHaveLength(1);
  });

  it('does not register malformed lifecycle listeners', () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const unsafeBridge = bridge as unknown as {
      onLifecycleStatus(listener: unknown): () => void;
    };
    const unsubscribe = unsafeBridge.onLifecycleStatus(null);

    expect(ipc.listeners.size).toBe(0);
    expect(() => unsubscribe()).not.toThrow();
    expect(ipc.removeListener).not.toHaveBeenCalled();
  });

  it('completes a pure cross-layer health round trip', async () => {
    let mainHandler: ((event: IpcInvokeEventLike, input: unknown) => unknown) | undefined;
    const service: ApplicationService = {
      health(request) {
        return Promise.resolve(validResult(request).value);
      },
    };
    registerApplicationIpc({
      ipcMain: {
        handle: (_channel, handler) => {
          mainHandler = handler;
        },
        removeHandler: () => undefined,
      },
      isAuthorizedSender: () => true,
      service,
    });
    const ipc = new FakeRenderer();
    ipc.invoke.mockImplementation((_channel, input) => {
      if (mainHandler === undefined) throw new Error('Expected main handler');
      return Promise.resolve(mainHandler({ sender: {}, senderFrame: {} }, input));
    });

    const request = validRequest();
    await expect(createDesktopBridge(ipc).health(request)).resolves.toEqual(validResult(request));
  });
});
