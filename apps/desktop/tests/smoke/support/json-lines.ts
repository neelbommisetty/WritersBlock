import { createInterface, type Interface } from 'node:readline';
import type { Readable } from 'node:stream';

import {
  DesktopOperationalEventSchema,
  type DesktopOperationalEvent,
} from '../../../src/main/instrumentation/index.js';

interface EventWaiter {
  readonly predicate: (event: DesktopOperationalEvent) => boolean;
  readonly reject: (reason: Error) => void;
  readonly resolve: (event: DesktopOperationalEvent) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export class JsonLinesEventCollector {
  readonly #events: DesktopOperationalEvent[] = [];
  readonly #readline: Interface;
  readonly #waiters = new Set<EventWaiter>();

  constructor(stdout: Readable) {
    this.#readline = createInterface({ input: stdout });
    this.#readline.on('line', (line) => {
      let candidate: unknown;
      try {
        candidate = JSON.parse(line);
      } catch {
        return;
      }
      const parsed = DesktopOperationalEventSchema.safeParse(candidate);
      if (!parsed.success) return;

      this.#events.push(parsed.data);
      for (const waiter of this.#waiters) {
        if (!waiter.predicate(parsed.data)) continue;
        clearTimeout(waiter.timer);
        this.#waiters.delete(waiter);
        waiter.resolve(parsed.data);
      }
    });
  }

  close(): void {
    this.#readline.close();
    for (const waiter of this.#waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error('Operational event collection closed.'));
    }
    this.#waiters.clear();
  }

  waitForEvent(
    predicate: (event: DesktopOperationalEvent) => boolean,
    timeoutMs: number,
  ): Promise<DesktopOperationalEvent> {
    const existing = this.#events.find(predicate);
    if (existing !== undefined) return Promise.resolve(existing);

    return new Promise((resolve, reject) => {
      const waiter: EventWaiter = {
        predicate,
        reject,
        resolve,
        timer: setTimeout(() => {
          this.#waiters.delete(waiter);
          reject(new Error('Timed out waiting for a desktop operational event.'));
        }, timeoutMs),
      };
      this.#waiters.add(waiter);
    });
  }
}
