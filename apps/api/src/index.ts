import { serve } from '@hono/node-server';

import { configureProviderDefaults } from './bootstrapProviders.js';

configureProviderDefaults();

const { app } = await import('./server.js');

const port = Number.parseInt(process.env.PORT ?? '3000', 10);

serve({
  fetch: app.fetch,
  port,
});

console.log(`🪄 WritersBlock API listening on http://localhost:${port}`);
