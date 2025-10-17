import { createLogger } from '@writers-block/logger';

import { seedCatalogsFromFallback } from '../src/catalog/service.js';
import { prisma } from '../src/db/client.js';

const logger = createLogger('api:seed');

const main = async () => {
  logger.info('Seeding catalog tables from fallback JSON');
  await seedCatalogsFromFallback();
  logger.info('Catalog seeding complete');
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
