import { DesktopOperationalEventSchema } from './desktop-events.js';

export interface DesktopEventSink {
  write(event: unknown): boolean;
}

export interface JsonLinesSinkDependencies {
  readonly writeLine: (line: string) => void;
}

export function createJsonLinesSink({ writeLine }: JsonLinesSinkDependencies): DesktopEventSink {
  return Object.freeze({
    write(event: unknown): boolean {
      const parsed = DesktopOperationalEventSchema.safeParse(event);
      if (!parsed.success) return false;

      try {
        writeLine(`${JSON.stringify(parsed.data)}\n`);
        return true;
      } catch {
        return false;
      }
    },
  });
}
