import { createLogger } from '@writers-block/logger';

import { seedCatalogsFromFallback, syncCatalogsFromFallback } from '../src/catalog/service.js';
import { prisma } from '../src/db/client.js';

const logger = createLogger('api:seed');

const main = async () => {
  const shouldSync = process.argv.includes('--sync');

  if (shouldSync) {
    logger.info('Syncing catalog tables from fallback JSON (updating existing entries)');
    await syncCatalogsFromFallback();
    logger.info('Catalog sync complete');
  } else {
    logger.info('Seeding catalog tables from fallback JSON (new entries only)');
    await seedCatalogsFromFallback();
    logger.info('Catalog seeding complete');
  }
};

main()
  .catch((error) => {
    logger.error('Catalog seeding failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
