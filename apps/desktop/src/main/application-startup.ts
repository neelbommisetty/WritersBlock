import type { OperationalAttempt } from './instrumentation/index.js';

export interface RunApplicationStartupOptions {
  readonly attempt: OperationalAttempt;
  readonly start: () => Promise<void>;
}

export async function runApplicationStartup({
  attempt,
  start,
}: RunApplicationStartupOptions): Promise<boolean> {
  try {
    await start();
    attempt.succeeded();
    return true;
  } catch {
    attempt.failed();
    return false;
  }
}
