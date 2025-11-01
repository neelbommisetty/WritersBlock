import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    dir,
  },
  resolve: {
    alias: {
      '~': resolve(dir, 'src'),
      '@writers-block/ai-core': resolve(dir, '../..', 'libs/ai-core/src/index.ts'),
      '@writers-block/ai-providers': resolve(dir, '../..', 'libs/ai-providers/src/index.ts'),
      '@writers-block/logger': resolve(dir, '../..', 'libs/logger/src/index.ts'),
    },
  },
});

