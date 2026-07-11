import { describe, expect, it, vi } from 'vitest';

import { runApplicationStartup } from '../../src/main/application-startup.js';
import {
  createDesktopOperationalRecorder,
  type OperationalAttempt,
} from '../../src/main/instrumentation/index.js';

function createAttempt(): OperationalAttempt & {
  failed: ReturnType<typeof vi.fn<() => void>>;
  succeeded: ReturnType<typeof vi.fn<() => void>>;
} {
  return { failed: vi.fn<() => void>(), succeeded: vi.fn<() => void>() };
}

describe('application startup instrumentation', () => {
  it('reports success only after startup work resolves', async () => {
    const attempt = createAttempt();
    let finishStartup: (() => void) | undefined;
    const startupWork = new Promise<void>((resolve) => {
      finishStartup = resolve;
    });
    const result = runApplicationStartup({ attempt, start: () => startupWork });

    expect(attempt.succeeded).not.toHaveBeenCalled();
    finishStartup?.();

    await expect(result).resolves.toBe(true);
    expect(attempt.succeeded).toHaveBeenCalledOnce();
    expect(attempt.failed).not.toHaveBeenCalled();
  });

  it('discards thrown startup details and reports only failure', async () => {
    const attempt = createAttempt();
    const secret = '/Users/writer/private-manuscript.md provider token';

    await expect(
      runApplicationStartup({
        attempt,
        start: () => Promise.reject(new Error(secret)),
      }),
    ).resolves.toBe(false);
    expect(attempt.failed).toHaveBeenCalledOnce();
    expect(attempt.succeeded).not.toHaveBeenCalled();
    expect(JSON.stringify(attempt.failed.mock.calls)).not.toContain(secret);
  });

  it('composes startup work and the recorder into a consumable ready event', async () => {
    const events: unknown[] = [];
    const recorder = createDesktopOperationalRecorder({
      getAppVersion: () => '0.1.0',
      now: vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(18),
      occurredAt: () => 1_750_000_000_000,
      sink: {
        write(event) {
          events.push(event);
          return true;
        },
      },
    });

    await expect(
      runApplicationStartup({
        attempt: recorder.beginStartup(),
        start: () => Promise.resolve(),
      }),
    ).resolves.toBe(true);
    expect(events).toEqual([
      expect.objectContaining({
        durationMs: 8,
        event: 'desktop.startup.succeeded',
        outcome: 'success',
        route: 'desktop:startup',
      }),
    ]);
  });
});
