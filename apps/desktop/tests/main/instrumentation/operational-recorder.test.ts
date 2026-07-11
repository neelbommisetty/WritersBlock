import { describe, expect, it } from 'vitest';

import {
  createDesktopOperationalRecorder,
  type DesktopOperationalEvent,
} from '../../../src/main/instrumentation/index.js';

function createHarness() {
  const events: unknown[] = [];
  let monotonicTime = 20;
  const recorder = createDesktopOperationalRecorder({
    getAppVersion: () => '0.1.0',
    now: () => {
      const current = monotonicTime;
      monotonicTime += 7;
      return current;
    },
    occurredAt: () => 1_750_000_000_000,
    sink: {
      write(event) {
        events.push(event);
        return true;
      },
    },
  });
  return { events, recorder };
}

describe('desktop operational recorder', () => {
  it('records one terminal startup success event with monotonic duration', () => {
    const { events, recorder } = createHarness();
    const attempt = recorder.beginStartup();

    attempt.succeeded();
    attempt.failed();

    expect(events).toEqual([
      {
        appVersion: '0.1.0',
        durationMs: 7,
        event: 'desktop.startup.succeeded',
        method: 'BOOT',
        occurredAt: 1_750_000_000_000,
        outcome: 'success',
        process: 'main',
        route: 'desktop:startup',
        schemaVersion: 1,
      },
    ] satisfies DesktopOperationalEvent[]);
  });

  it('records safe startup and health failure codes without accepting errors or metadata', () => {
    const { events, recorder } = createHarness();

    recorder.beginStartup().failed();
    recorder.beginHealth().failed('INTERNAL_ERROR');

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      errorCode: 'STARTUP_FAILED',
      event: 'desktop.startup.failed',
    });
    expect(events[1]).toMatchObject({
      errorCode: 'INTERNAL_ERROR',
      event: 'desktop.health.failed',
    });
  });

  it('contains sink, version, and clock adapter failures', () => {
    let clockCalls = 0;
    const recorder = createDesktopOperationalRecorder({
      getAppVersion() {
        throw new Error('private version adapter failure');
      },
      now() {
        clockCalls += 1;
        throw new Error('private clock failure');
      },
      sink: {
        write() {
          throw new Error('private sink failure');
        },
      },
    });

    expect(() => recorder.beginStartup().succeeded()).not.toThrow();
    expect(() => recorder.beginHealth().failed('INVALID_REQUEST')).not.toThrow();
    expect(clockCalls).toBeGreaterThan(0);
  });
});
