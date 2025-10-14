import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ShutdownModule = typeof import('../analytics/posthog.js');

describe('api entrypoint shutdown behaviour', () => {
  const onceSpy = vi.spyOn(process, 'once');
  const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const flushAsync = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.doUnmock('../server.js');
    vi.doUnmock('../analytics/posthog.js');
    vi.doUnmock('@hono/node-server');
  });

  afterAll(() => {
    onceSpy.mockRestore();
    exitSpy.mockRestore();
  });

  it('flushes analytics on termination signals', async () => {
    const shutdownPosthogMock = vi.fn<Parameters<ShutdownModule['shutdownPosthog']>, ReturnType<ShutdownModule['shutdownPosthog']>>(
      async () => {}
    );
    const serveMock = vi.fn();
    const app = { fetch: vi.fn() };

    vi.doMock('../analytics/posthog.js', () => ({ shutdownPosthog: shutdownPosthogMock }));
    vi.doMock('../server.js', () => ({ app, default: app }));
    vi.doMock('@hono/node-server', () => ({ serve: serveMock }));

    await import('../index.js');

    const sigintCall = onceSpy.mock.calls.find(([event]) => event === 'SIGINT');
    expect(sigintCall?.[1]).toBeTypeOf('function');
    const sigintHandler = sigintCall?.[1] as (() => void) | undefined;

    sigintHandler?.();
    await flushAsync();

    expect(shutdownPosthogMock).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledWith(130);

    const sigtermCall = onceSpy.mock.calls.find(([event]) => event === 'SIGTERM');
    expect(sigtermCall?.[1]).toBeTypeOf('function');
    const sigtermHandler = sigtermCall?.[1] as (() => void) | undefined;

    sigtermHandler?.();
    await flushAsync();

    expect(shutdownPosthogMock).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenLastCalledWith(143);

    const beforeExitCall = onceSpy.mock.calls.find(([event]) => event === 'beforeExit');
    expect(beforeExitCall?.[1]).toBeTypeOf('function');
    const beforeExitHandler = beforeExitCall?.[1] as ((code: number) => void) | undefined;

    beforeExitHandler?.(0);
    await flushAsync();

    expect(shutdownPosthogMock).toHaveBeenCalledTimes(1);
  });

  it('flushes analytics when the event loop drains naturally', async () => {
    const shutdownPosthogMock = vi.fn<Parameters<ShutdownModule['shutdownPosthog']>, ReturnType<ShutdownModule['shutdownPosthog']>>(
      async () => {}
    );
    const serveMock = vi.fn();
    const app = { fetch: vi.fn() };

    vi.doMock('../analytics/posthog.js', () => ({ shutdownPosthog: shutdownPosthogMock }));
    vi.doMock('../server.js', () => ({ app, default: app }));
    vi.doMock('@hono/node-server', () => ({ serve: serveMock }));

    await import('../index.js');

    const beforeExitCall = onceSpy.mock.calls.find(([event]) => event === 'beforeExit');
    expect(beforeExitCall?.[1]).toBeTypeOf('function');
    const beforeExitHandler = beforeExitCall?.[1] as ((code: number) => void) | undefined;

    beforeExitHandler?.(0);
    await flushAsync();

    expect(shutdownPosthogMock).toHaveBeenCalledTimes(1);
    expect(exitSpy).not.toHaveBeenCalled();
  });
});
