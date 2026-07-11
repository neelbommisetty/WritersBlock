import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  createRendererContentSecurityPolicy,
  DEVELOPMENT_CSP_NONCE,
  parseDevelopmentRendererUrl,
  resolveProductionRendererAsset,
} from '../../src/main/security/renderer-policy.js';

const rendererRoot = resolve('/Applications/WritersBlock.app/Contents/Resources/app/dist/renderer');

describe('production renderer asset policy', () => {
  it('resolves the application root and controlled nested assets beneath the renderer root', () => {
    expect(resolveProductionRendererAsset('writersblock://app', rendererRoot)).toBe(
      join(rendererRoot, 'index.html'),
    );
    expect(resolveProductionRendererAsset('writersblock://app/', rendererRoot)).toBe(
      join(rendererRoot, 'index.html'),
    );
    expect(
      resolveProductionRendererAsset('writersblock://app/assets/index-CBIEOjxY.js', rendererRoot),
    ).toBe(join(rendererRoot, 'assets', 'index-CBIEOjxY.js'));
    expect(resolveProductionRendererAsset('writersblock://app/%69ndex.html', rendererRoot)).toBe(
      join(rendererRoot, 'index.html'),
    );
  });

  it.each([
    'writersblock://app/../outside.txt',
    'writersblock://app/./index.html',
    'writersblock://app/assets/../../outside.txt',
    'writersblock://app/%2e%2e/outside.txt',
    'writersblock://app/%2E%2E/outside.txt',
    'writersblock://app/%2e./outside.txt',
    'writersblock://app/%252e%252e/outside.txt',
    'writersblock://app/assets%2f..%2foutside.txt',
    'writersblock://app/assets%252f..%252foutside.txt',
    'writersblock://app/assets\\outside.txt',
    'writersblock://app/assets/%5coutside.txt',
    'writersblock://app/assets//index.js',
    'writersblock://app//etc/passwd',
    'writersblock://app/%00index.html',
    'writersblock://app/%E0%A4%A',
    'writersblock://app/C%3a/Windows/system.ini',
  ])('rejects traversal or separator input %s', (url) => {
    expect(resolveProductionRendererAsset(url, rendererRoot)).toBeNull();
  });

  it.each([
    'https://app/index.html',
    'http://app/index.html',
    'writersblocks://app/index.html',
    'writersblock://evil/index.html',
    'writersblock://app.evil/index.html',
    'writersblock://user@app/index.html',
    'writersblock://user:password@app/index.html',
    'writersblock://app:5173/index.html',
    'writersblock:/app/index.html',
    'writersblock://app/index.html?asset=1',
    'writersblock://app/index.html#fragment',
    'WRITERSBLOCK://app/index.html',
    'writersblock://APP/index.html',
  ])('rejects an unexpected production renderer origin or component %s', (url) => {
    expect(resolveProductionRendererAsset(url, rendererRoot)).toBeNull();
  });

  it('rejects a non-absolute renderer root', () => {
    expect(resolveProductionRendererAsset('writersblock://app/index.html', 'dist/renderer')).toBe(
      null,
    );
  });
});

describe('development renderer URL policy', () => {
  it.each([
    ['http://localhost:5173', 'http://localhost:5173/'],
    ['http://localhost:5173/', 'http://localhost:5173/'],
    ['http://127.0.0.1:4173', 'http://127.0.0.1:4173/'],
    ['http://localhost:1', 'http://localhost:1/'],
    ['http://127.0.0.1:65535', 'http://127.0.0.1:65535/'],
  ])('accepts the exact loopback origin %s', (input, expectedHref) => {
    expect(parseDevelopmentRendererUrl(input)?.href).toBe(expectedHref);
  });

  it.each([
    'https://localhost:5173',
    'http://0.0.0.0:5173',
    'http://[::1]:5173',
    'http://127.0.0.2:5173',
    'http://127.1:5173',
    'http://localhost.evil:5173',
    'http://evil-localhost:5173',
    'http://user@localhost:5173',
    'http://user:password@localhost:5173',
    'http://localhost',
    'http://localhost:',
    'http://localhost:0',
    'http://localhost:01',
    'http://localhost:65536',
    'http://localhost:999999',
    'http://localhost:-1',
    'http://localhost:+5173',
    'http://localhost:port',
    'http://localhost:5173/app',
    'http://localhost:5173//',
    'http://localhost:5173?query=1',
    'http://localhost:5173/#fragment',
    'http://localhost:5173/?query=1',
    'HTTP://localhost:5173',
    'http://LOCALHOST:5173',
    ' http://localhost:5173',
    'http://localhost:5173\n',
  ])('rejects non-exact development URL %s', (url) => {
    expect(parseDevelopmentRendererUrl(url)).toBeNull();
  });
});

describe('renderer content security policy', () => {
  it('keeps production free of development origins and unsafe allowances', () => {
    const policy = createRendererContentSecurityPolicy({ mode: 'production' });

    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("style-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain('localhost');
    expect(policy).not.toContain('127.0.0.1');
    expect(policy).not.toContain('http:');
    expect(policy).not.toContain('ws:');
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).not.toContain("'unsafe-eval'");
  });

  it.each(['http://localhost:5173', 'http://127.0.0.1:4173'])(
    'relaxes development policy only for the selected origin %s',
    (developmentUrl) => {
      const policy = createRendererContentSecurityPolicy({ developmentUrl, mode: 'development' });
      const origin = new URL(developmentUrl).origin;
      const websocketOrigin = origin.replace(/^http:/, 'ws:');

      expect(policy).toContain(`connect-src 'self' ${origin} ${websocketOrigin}`);
      expect(policy).toContain(`script-src 'self' ${origin} 'nonce-${DEVELOPMENT_CSP_NONCE}'`);
      expect(policy).toContain(`style-src 'self' ${origin} 'unsafe-inline'`);
      expect(policy).not.toContain("'unsafe-eval'");
      expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
      expect(policy).not.toContain('http: *');
      expect(policy).not.toContain('ws: *');
    },
  );

  it('rejects an invalid development origin instead of falling back broadly', () => {
    expect(() =>
      createRendererContentSecurityPolicy({
        developmentUrl: 'http://localhost.evil:5173',
        mode: 'development',
      }),
    ).toThrow('not an approved loopback origin');
  });
});
