import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    root: __dirname,
    globals: true,
    include: ['lib/convex/__tests__/**/*.test.ts', 'convex/__tests__/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': __dirname,
    },
  },
});
