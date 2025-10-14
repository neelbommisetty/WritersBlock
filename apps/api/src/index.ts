import { config } from 'dotenv';
import { serve } from '@hono/node-server';
import { createLogger, getLogLevel, setLogLevel, type LogLevel } from '@writers-block/logger';

const configureEnvironment = config as () => void;

configureEnvironment();

const logger = createLogger('api:index');

const environment = process.env.NODE_ENV ?? 'development';

const normaliseLogLevel = (value: string | undefined): LogLevel | undefined => {
  if (value === undefined) {
    return undefined;
  }

  const candidate = value.trim().toUpperCase();

  if (candidate.length === 0) {
    return undefined;
  }

  const allowedLevels: LogLevel[] = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'];

  return allowedLevels.includes(candidate as LogLevel) ? (candidate as LogLevel) : undefined;
};

const rawLogLevel = process.env.LOG_LEVEL;
const logLevelFromEnv = normaliseLogLevel(rawLogLevel);

if (logLevelFromEnv !== undefined) {
  setLogLevel(logLevelFromEnv);
  logger.info('Configured log level from environment', { logLevel: logLevelFromEnv });
} else {
  if (rawLogLevel !== undefined) {
    logger.warn('Received unsupported LOG_LEVEL value; falling back to default', {
      provided: rawLogLevel,
    });
  }

  if (environment !== 'production') {
    setLogLevel('TRACE');
    logger.info('Enabled verbose logging for development defaults');
  }
}

logger.info('Bootstrapping WritersBlock API', {
  environment,
  logLevel: getLogLevel(),
});

const { app } = await import('./server.js');
const { shutdownPosthog } = await import('./analytics/posthog.js');

type ShutdownReason =
  | { reason: 'beforeExit'; code: number }
  | { reason: 'signal'; signal: NodeJS.Signals };

let hasFlushedAnalytics = false;

const flushAnalytics = async (details: ShutdownReason): Promise<void> => {
  if (hasFlushedAnalytics) {
    return;
  }

  hasFlushedAnalytics = true;

  logger.info('Flushing PostHog analytics before shutdown', details);
  await shutdownPosthog();
  logger.info('Completed PostHog analytics shutdown');
};

process.once('beforeExit', (code) => {
  void flushAnalytics({ reason: 'beforeExit', code });
});

const terminationSignals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
const signalExitCodes: Partial<Record<NodeJS.Signals, number>> = {
  SIGINT: 130,
  SIGTERM: 143,
};

for (const signal of terminationSignals) {
  process.once(signal, () => {
    const exitCode = signalExitCodes[signal] ?? 0;

    void flushAnalytics({ reason: 'signal', signal }).finally(() => {
      process.exit(exitCode);
    });
  });
}

const port = Number.parseInt(process.env.PORT ?? '4000', 10);

serve({
  fetch: app.fetch,
  port,
});

logger.info('🪄 WritersBlock API listening', {
  port,
  url: `http://localhost:${port}`,
});
