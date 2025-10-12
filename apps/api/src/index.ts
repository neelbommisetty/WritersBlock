import { config as loadEnv } from 'dotenv';
import { serve } from '@hono/node-server';
import { createLogger, getLogLevel, setLogLevel } from '@writers-block/logger';

import { configureProviderDefaults } from './bootstrapProviders.js';

loadEnv();

const logger = createLogger('api:index');

const environment = process.env.NODE_ENV ?? 'development';
const shouldEnableVerboseLogging =
  process.env.LOG_LEVEL === undefined &&
  process.env.WRITERSBLOCK_LOG_LEVEL === undefined &&
  environment !== 'production';

if (shouldEnableVerboseLogging) {
  setLogLevel('TRACE');
  logger.info('Enabled verbose logging for development defaults');
}

logger.info('Bootstrapping WritersBlock API', {
  environment,
  logLevel: getLogLevel(),
});

configureProviderDefaults();

const { app } = await import('./server.js');

const port = Number.parseInt(process.env.PORT ?? '3000', 10);

serve({
  fetch: app.fetch,
  port,
});

logger.info('🪄 WritersBlock API listening', {
  port,
  url: `http://localhost:${port}`,
});
