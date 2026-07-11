import { describe, expect, it } from 'vitest';

import {
  createTrustedMainDocumentPolicy,
  isAuthorizedApplicationSender,
  PRODUCTION_MAIN_DOCUMENT_URL,
  type SenderFrameLike,
  type SenderWebContentsLike,
  type TrustedMainDocumentPolicy,
} from '../../src/main/security/web-contents-policy.js';

const DEVELOPMENT_INPUT = 'http://localhost:5173';
const DEVELOPMENT_URL = 'http://localhost:5173/';

function createWebContents(url: string): {
  frame: SenderFrameLike;
  webContents: SenderWebContentsLike;
} {
  const frame = { url };
  return {
    frame,
    webContents: {
      isDestroyed: () => false,
      mainFrame: frame,
    },
  };
}

function expectAuthorized(url: string, policy: TrustedMainDocumentPolicy): void {
  const candidate = createWebContents(url);
  expect(
    isAuthorizedApplicationSender(
      { sender: candidate.webContents, senderFrame: candidate.frame },
      candidate.webContents,
      policy,
    ),
  ).toBe(true);
}

function expectUnauthorized(url: string, policy: TrustedMainDocumentPolicy): void {
  const candidate = createWebContents(url);
  expect(
    isAuthorizedApplicationSender(
      { sender: candidate.webContents, senderFrame: candidate.frame },
      candidate.webContents,
      policy,
    ),
  ).toBe(false);
}

describe('trusted main-document policy', () => {
  it('trusts exactly the production document in production', () => {
    const policy = createTrustedMainDocumentPolicy({ mode: 'production' });

    expect(policy.mode).toBe('production');
    expect(policy.trustedMainDocumentUrl).toBe(PRODUCTION_MAIN_DOCUMENT_URL);
    expect(policy.isTrustedMainDocument(PRODUCTION_MAIN_DOCUMENT_URL)).toBe(true);
    for (const url of [
      'writersblock://app',
      'writersblock://app/',
      'writersblock://app/other.html',
      'writersblock://other/index.html',
      'https://app/index.html',
      `${PRODUCTION_MAIN_DOCUMENT_URL}?query=1`,
      `${PRODUCTION_MAIN_DOCUMENT_URL}#fragment`,
      DEVELOPMENT_URL,
    ]) {
      expect(policy.isTrustedMainDocument(url)).toBe(false);
    }
  });

  it('trusts only the normalized development root in development', () => {
    const policy = createTrustedMainDocumentPolicy({
      developmentUrl: DEVELOPMENT_INPUT,
      mode: 'development',
    });

    expect(policy.mode).toBe('development');
    expect(policy.trustedMainDocumentUrl).toBe(DEVELOPMENT_URL);
    expect(policy.isTrustedMainDocument(DEVELOPMENT_URL)).toBe(true);
    for (const url of [
      DEVELOPMENT_INPUT,
      'http://127.0.0.1:5173/',
      'http://localhost:5173/other',
      'http://localhost:5173/?query=1',
      'http://localhost:5173/#fragment',
      PRODUCTION_MAIN_DOCUMENT_URL,
    ]) {
      expect(policy.isTrustedMainDocument(url)).toBe(false);
    }
  });

  it.each([
    'https://localhost:5173',
    'http://0.0.0.0:5173',
    'http://127.0.0.2:5173',
    'http://localhost.evil:5173',
    'http://localhost',
    'http://localhost:0',
    'http://localhost:01',
    'http://localhost:65536',
    'http://localhost:5173/other',
    'http://localhost:5173/?query=1',
    'http://localhost:5173/#fragment',
  ])('rejects unsafe development configuration %s', (developmentUrl) => {
    expect(() => createTrustedMainDocumentPolicy({ developmentUrl, mode: 'development' })).toThrow(
      'not an approved loopback origin',
    );
  });

  it('denies every renderer-initiated capability, including trusted navigation', () => {
    for (const policy of [
      createTrustedMainDocumentPolicy({ mode: 'production' }),
      createTrustedMainDocumentPolicy({ developmentUrl: DEVELOPMENT_INPUT, mode: 'development' }),
    ]) {
      for (const url of [
        policy.trustedMainDocumentUrl,
        `${policy.trustedMainDocumentUrl}?query=1`,
        `${policy.trustedMainDocumentUrl}#fragment`,
        'https://example.com/',
        'mailto:user@example.com',
      ]) {
        expect(policy.allowsNavigation(url)).toBe(false);
        expect(policy.allowsNewWindow(url)).toBe(false);
        expect(policy.allowsExternalProtocol(url)).toBe(false);
        expect(policy.allowsSubframe(url)).toBe(false);
      }
      for (const permission of ['clipboard-read', 'media', 'notifications', 'unknown']) {
        expect(policy.allowsPermission(permission)).toBe(false);
      }
    }
  });
});

describe('application sender authorization', () => {
  it('accepts exact current senders only in their active environment', () => {
    const productionPolicy = createTrustedMainDocumentPolicy({ mode: 'production' });
    const developmentPolicy = createTrustedMainDocumentPolicy({
      developmentUrl: DEVELOPMENT_INPUT,
      mode: 'development',
    });

    expectAuthorized(PRODUCTION_MAIN_DOCUMENT_URL, productionPolicy);
    expectAuthorized(DEVELOPMENT_URL, developmentPolicy);
    expectUnauthorized(PRODUCTION_MAIN_DOCUMENT_URL, developmentPolicy);
    expectUnauthorized(DEVELOPMENT_URL, productionPolicy);
  });

  it('rejects wrong origin, path, protocol, query, and fragment', () => {
    const productionPolicy = createTrustedMainDocumentPolicy({ mode: 'production' });
    const developmentPolicy = createTrustedMainDocumentPolicy({
      developmentUrl: DEVELOPMENT_INPUT,
      mode: 'development',
    });

    for (const url of [
      'writersblock://other/index.html',
      'writersblock://app/other.html',
      'https://app/index.html',
      `${PRODUCTION_MAIN_DOCUMENT_URL}?query=1`,
      `${PRODUCTION_MAIN_DOCUMENT_URL}#fragment`,
    ]) {
      expectUnauthorized(url, productionPolicy);
    }
    for (const url of [
      'http://127.0.0.1:5173/',
      'http://localhost:5173/other',
      'https://localhost:5173/',
      `${DEVELOPMENT_URL}?query=1`,
      `${DEVELOPMENT_URL}#fragment`,
    ]) {
      expectUnauthorized(url, developmentPolicy);
    }
  });

  it('rejects wrong sender, wrong frame, null state, and stale contents', () => {
    const policy = createTrustedMainDocumentPolicy({ mode: 'production' });
    const current = createWebContents(PRODUCTION_MAIN_DOCUMENT_URL);

    expect(
      isAuthorizedApplicationSender(
        { sender: {}, senderFrame: current.frame },
        current.webContents,
        policy,
      ),
    ).toBe(false);
    expect(
      isAuthorizedApplicationSender(
        { sender: current.webContents, senderFrame: {} },
        current.webContents,
        policy,
      ),
    ).toBe(false);
    expect(
      isAuthorizedApplicationSender(
        { sender: current.webContents, senderFrame: current.frame },
        null,
        policy,
      ),
    ).toBe(false);
    expect(
      isAuthorizedApplicationSender(
        { sender: current.webContents, senderFrame: current.frame },
        undefined,
        policy,
      ),
    ).toBe(false);

    const withoutMainFrame: SenderWebContentsLike = {
      isDestroyed: () => false,
      mainFrame: null,
    };
    expect(
      isAuthorizedApplicationSender(
        { sender: withoutMainFrame, senderFrame: null },
        withoutMainFrame,
        policy,
      ),
    ).toBe(false);

    const stale = { ...current.webContents, isDestroyed: () => true };
    expect(
      isAuthorizedApplicationSender({ sender: stale, senderFrame: current.frame }, stale, policy),
    ).toBe(false);

    const frameWasReplaced = createWebContents(PRODUCTION_MAIN_DOCUMENT_URL);
    expect(
      isAuthorizedApplicationSender(
        { sender: frameWasReplaced.webContents, senderFrame: current.frame },
        frameWasReplaced.webContents,
        policy,
      ),
    ).toBe(false);
  });

  it('fails closed when current web contents cannot be inspected', () => {
    const policy = createTrustedMainDocumentPolicy({ mode: 'production' });
    const inaccessible = {
      get mainFrame(): SenderFrameLike {
        throw new Error('contents were destroyed');
      },
      isDestroyed: () => false,
    };

    expect(
      isAuthorizedApplicationSender(
        { sender: inaccessible, senderFrame: {} },
        inaccessible,
        policy,
      ),
    ).toBe(false);
  });
});
