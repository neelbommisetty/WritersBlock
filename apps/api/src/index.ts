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

process.on('beforeExit', async () => {
  await shutdownPosthog();
});

const port = Number.parseInt(process.env.PORT ?? '4000', 10);

serve({
  fetch: app.fetch,
  port,
});

logger.info('🪄 WritersBlock API listening', {
  port,
  url: `http://localhost:${port}`,
});
