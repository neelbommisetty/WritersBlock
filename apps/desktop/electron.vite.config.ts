import { resolve } from 'node:path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { UserConfig } from 'electron-vite';
import type { ConfigEnv } from 'vite';

import { DEVELOPMENT_CSP_NONCE } from './src/main/security/renderer-policy.js';

export function createElectronViteConfig({ command }: ConfigEnv): UserConfig {
  return {
    main: {
      build: {
        outDir: 'dist/main',
        rollupOptions: {
          input: resolve(import.meta.dirname, 'src/main/index.ts'),
        },
      },
    },
    preload: {
      build: {
        externalizeDeps: false,
        outDir: 'dist/preload',
        rollupOptions: {
          input: resolve(import.meta.dirname, 'src/preload/index.ts'),
          output: {
            entryFileNames: 'index.cjs',
            format: 'cjs',
            inlineDynamicImports: true,
          },
        },
      },
    },
    renderer: {
      root: resolve(import.meta.dirname, 'src/renderer'),
      plugins: [react()],
      ...(command === 'serve' ? { html: { cspNonce: DEVELOPMENT_CSP_NONCE } } : {}),
      build: {
        outDir: resolve(import.meta.dirname, 'dist/renderer'),
        emptyOutDir: true,
      },
    },
  };
}

export default defineConfig(createElectronViteConfig);
