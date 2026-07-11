import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';

import { createElectronViteConfig } from '../../electron.vite.config.js';
import {
  createRendererContentSecurityPolicy,
  DEVELOPMENT_CSP_NONCE,
} from '../../src/main/security/renderer-policy.js';

let server: ViteDevServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('Vite development CSP nonce', () => {
  it('nonces the real React refresh preamble and every script', async () => {
    const config = createElectronViteConfig({ command: 'serve', mode: 'development' });
    const renderer = config.renderer;
    if (renderer === undefined || typeof renderer.root !== 'string') {
      throw new Error('Expected a renderer root');
    }

    server = await createServer({
      ...renderer,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true },
    });
    const source = await readFile(resolve(renderer.root, 'index.html'), 'utf8');
    const transformed = await server.transformIndexHtml('/', source);
    const scriptTags = [...transformed.matchAll(/<script\b[^>]*>/gi)].map(([tag]) => tag);

    expect(scriptTags.some((tag) => !/\bsrc=/.test(tag))).toBe(true);
    expect(scriptTags.length).toBeGreaterThan(1);
    for (const tag of scriptTags) expect(tag).toContain(`nonce="${DEVELOPMENT_CSP_NONCE}"`);
    expect(transformed).toContain(`<meta property="csp-nonce" nonce="${DEVELOPMENT_CSP_NONCE}">`);

    const csp = createRendererContentSecurityPolicy({
      developmentUrl: 'http://localhost:5173',
      mode: 'development',
    });
    expect(csp).toContain(`'nonce-${DEVELOPMENT_CSP_NONCE}'`);
  });

  it('does not configure a development nonce for production', () => {
    const config = createElectronViteConfig({ command: 'build', mode: 'production' });
    expect(config.renderer?.html).toBeUndefined();
    expect(createRendererContentSecurityPolicy({ mode: 'production' })).not.toContain('nonce-');
  });
});
