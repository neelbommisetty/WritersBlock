import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Protocol, Session } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import {
  createActiveRendererEnvironment,
  createHardenedWebPreferences,
  installDefaultDenySessionPolicy,
  installDefaultDenyWebContentsPolicy,
  installDevelopmentContentSecurityPolicy,
  installProductionProtocol,
  registerWritersBlockSchemePrivileges,
  WRITERS_BLOCK_SCHEME,
} from '../../src/main/security/electron-security.js';
import {
  createTrustedMainDocumentPolicy,
  PRODUCTION_MAIN_DOCUMENT_URL,
} from '../../src/main/security/web-contents-policy.js';

describe('active renderer environment', () => {
  it('keeps packaged applications on production even when a development URL is supplied', () => {
    const environment = createActiveRendererEnvironment({
      developmentUrl: 'http://localhost.evil:5173',
      isPackaged: true,
    });

    expect(environment.mode).toBe('production');
    expect(environment.entryUrl).toBe(PRODUCTION_MAIN_DOCUMENT_URL);
    expect(environment.contentSecurityPolicy).toContain("connect-src 'none'");
    expect(environment.contentSecurityPolicy).not.toContain('localhost');
  });

  it('uses production when an unpackaged application has no development URL', () => {
    const environment = createActiveRendererEnvironment({ isPackaged: false });

    expect(environment.mode).toBe('production');
    expect(environment.entryUrl).toBe(PRODUCTION_MAIN_DOCUMENT_URL);
  });

  it('normalizes an exact loopback development URL and rejects unsafe input', () => {
    const environment = createActiveRendererEnvironment({
      developmentUrl: 'http://127.0.0.1:5173',
      isPackaged: false,
    });

    expect(environment.mode).toBe('development');
    expect(environment.entryUrl).toBe('http://127.0.0.1:5173/');
    expect(environment.contentSecurityPolicy).toContain('http://127.0.0.1:5173');
    expect(environment.contentSecurityPolicy).toContain('ws://127.0.0.1:5173');

    expect(() =>
      createActiveRendererEnvironment({
        developmentUrl: 'http://localhost.evil:5173',
        isPackaged: false,
      }),
    ).toThrow('not an approved loopback origin');
  });
});

describe('custom scheme privileges', () => {
  it('registers only the exact required privileges and no CSP bypass', () => {
    const registerSchemesAsPrivileged = vi.fn<Protocol['registerSchemesAsPrivileged']>();

    registerWritersBlockSchemePrivileges({ registerSchemesAsPrivileged });

    expect(registerSchemesAsPrivileged).toHaveBeenCalledOnce();
    expect(registerSchemesAsPrivileged).toHaveBeenCalledWith([
      {
        privileges: { codeCache: true, secure: true, standard: true },
        scheme: WRITERS_BLOCK_SCHEME,
      },
    ]);
    const registration = registerSchemesAsPrivileged.mock.calls[0]?.[0][0];
    expect(registration?.privileges).not.toHaveProperty('bypassCSP');
    expect(registration?.privileges).not.toHaveProperty('allowServiceWorkers');
    expect(registration?.privileges).not.toHaveProperty('allowExtensions');
    expect(registration?.privileges).not.toHaveProperty('corsEnabled');
  });
});

describe('production protocol adapter', () => {
  type ProtocolHandler = Parameters<Protocol['handle']>[1];

  function createProtocolHarness(): {
    fetchFile: ReturnType<typeof vi.fn<(url: string) => Promise<Response>>>;
    handler: () => ProtocolHandler;
    protocol: Pick<Protocol, 'handle' | 'unhandle'>;
    rendererRoot: string;
    unhandle: ReturnType<typeof vi.fn<Protocol['unhandle']>>;
  } {
    let installedHandler: ProtocolHandler | undefined;
    const handle = vi.fn<Protocol['handle']>((_scheme, handler) => {
      installedHandler = handler;
    });
    const unhandle = vi.fn<Protocol['unhandle']>();
    return {
      fetchFile: vi.fn<(url: string) => Promise<Response>>(),
      handler: () => {
        if (installedHandler === undefined) throw new Error('Expected protocol handler');
        return installedHandler;
      },
      protocol: { handle, unhandle },
      rendererRoot: resolve('/Applications/WritersBlock.app/Contents/Resources/app/dist/renderer'),
      unhandle,
    };
  }

  async function request(handler: ProtocolHandler, method: string, url: string): Promise<Response> {
    return await handler({ method, url } as Request);
  }

  it('serves the main document and nested assets with CSP, nosniff, and preserved MIME', async () => {
    const harness = createProtocolHarness();
    harness.fetchFile
      .mockResolvedValueOnce(
        new Response('<!doctype html>', {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response('export {};', {
          headers: { 'Content-Type': 'text/javascript' },
          status: 200,
        }),
      );
    installProductionProtocol({
      contentSecurityPolicy: "default-src 'none'",
      fetchFile: harness.fetchFile,
      protocol: harness.protocol,
      rendererRoot: harness.rendererRoot,
    });

    const mainResponse = await request(harness.handler(), 'GET', PRODUCTION_MAIN_DOCUMENT_URL);
    expect(mainResponse.status).toBe(200);
    expect(await mainResponse.text()).toBe('<!doctype html>');
    expect(mainResponse.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(mainResponse.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(mainResponse.headers.get('x-content-type-options')).toBe('nosniff');
    expect(harness.fetchFile).toHaveBeenNthCalledWith(
      1,
      pathToFileURL(join(harness.rendererRoot, 'index.html')).href,
    );

    const assetResponse = await request(
      harness.handler(),
      'GET',
      'writersblock://app/assets/index-ABC123.js',
    );
    expect(assetResponse.status).toBe(200);
    expect(assetResponse.headers.get('content-type')).toBe('text/javascript');
    expect(assetResponse.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(assetResponse.headers.get('x-content-type-options')).toBe('nosniff');
    expect(harness.fetchFile).toHaveBeenNthCalledWith(
      2,
      pathToFileURL(join(harness.rendererRoot, 'assets', 'index-ABC123.js')).href,
    );
  });

  it('rejects wrong methods and traversal without touching the filesystem adapter', async () => {
    const harness = createProtocolHarness();
    installProductionProtocol({
      contentSecurityPolicy: "default-src 'none'",
      fetchFile: harness.fetchFile,
      protocol: harness.protocol,
      rendererRoot: harness.rendererRoot,
    });

    const wrongMethod = await request(harness.handler(), 'POST', PRODUCTION_MAIN_DOCUMENT_URL);
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(wrongMethod.headers.get('x-content-type-options')).toBe('nosniff');

    for (const url of [
      'writersblock://app/%2e%2e/secret.txt',
      'writersblock://app/assets%252f..%252fsecret.txt',
      'writersblock://evil/index.html',
    ]) {
      const response = await request(harness.handler(), 'GET', url);
      expect(response.status).toBe(404);
      expect(response.headers.get('content-security-policy')).toBe("default-src 'none'");
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
    expect(harness.fetchFile).not.toHaveBeenCalled();
  });

  it('converts file fetch rejection to a content-free safe response', async () => {
    const harness = createProtocolHarness();
    harness.fetchFile.mockRejectedValue(new Error('/private/writer/secret.txt'));
    installProductionProtocol({
      contentSecurityPolicy: "default-src 'none'",
      fetchFile: harness.fetchFile,
      protocol: harness.protocol,
      rendererRoot: harness.rendererRoot,
    });

    const response = await request(harness.handler(), 'GET', PRODUCTION_MAIN_DOCUMENT_URL);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    expect(JSON.stringify([...response.headers])).not.toContain('/private/writer');
  });

  it('unhandles the scheme exactly once', () => {
    const harness = createProtocolHarness();
    const dispose = installProductionProtocol({
      contentSecurityPolicy: "default-src 'none'",
      fetchFile: harness.fetchFile,
      protocol: harness.protocol,
      rendererRoot: harness.rendererRoot,
    });

    dispose();
    dispose();
    expect(harness.unhandle).toHaveBeenCalledOnce();
    expect(harness.unhandle).toHaveBeenCalledWith(WRITERS_BLOCK_SCHEME);
  });
});

describe('development CSP response adapter', () => {
  type HeadersListener = (
    details: {
      resourceType: string;
      responseHeaders?: Record<string, string[]>;
      url: string;
    },
    callback: (response: { responseHeaders?: Record<string, string[]> }) => void,
  ) => void;

  function createWebRequestHarness(): {
    listener: () => HeadersListener;
    onHeadersReceived: ReturnType<typeof vi.fn>;
    session: Pick<Session, 'webRequest'>;
  } {
    let installedListener: HeadersListener | undefined;
    const onHeadersReceived = vi.fn((filterOrListener: unknown, listener?: HeadersListener) => {
      if (listener !== undefined) installedListener = listener;
      if (filterOrListener === null) installedListener = undefined;
    });
    return {
      listener: () => {
        if (installedListener === undefined) throw new Error('Expected headers listener');
        return installedListener;
      },
      onHeadersReceived,
      session: { webRequest: { onHeadersReceived } } as unknown as Pick<Session, 'webRequest'>,
    };
  }

  it('replaces CSP case-insensitively on only the exact main document', () => {
    const harness = createWebRequestHarness();
    installDevelopmentContentSecurityPolicy({
      contentSecurityPolicy: "default-src 'none'; script-src 'self'",
      session: harness.session,
      trustedMainDocumentUrl: 'http://localhost:5173/',
    });
    expect(harness.onHeadersReceived.mock.calls[0]?.[0]).toEqual({
      urls: ['http://localhost:5173/*'],
    });

    const callback = vi.fn<(response: { responseHeaders?: Record<string, string[]> }) => void>();
    harness.listener()(
      {
        resourceType: 'mainFrame',
        responseHeaders: {
          'content-security-policy': ["default-src 'self'"],
          'CoNtEnT-SeCuRiTy-PoLiCy': ["script-src 'unsafe-inline'"],
          Server: ['vite'],
        },
        url: 'http://localhost:5173/',
      },
      callback,
    );

    expect(callback).toHaveBeenCalledOnce();
    const headers = callback.mock.calls[0]?.[0].responseHeaders;
    expect(headers).toEqual({
      'Content-Security-Policy': ["default-src 'none'; script-src 'self'"],
      Server: ['vite'],
      'X-Content-Type-Options': ['nosniff'],
    });
  });

  it.each([
    ['http://localhost:5173/other', 'mainFrame'],
    ['http://localhost:5173/', 'subFrame'],
    ['http://127.0.0.1:5173/', 'mainFrame'],
  ])('leaves nonmatching response %s (%s) unchanged', (url, resourceType) => {
    const harness = createWebRequestHarness();
    installDevelopmentContentSecurityPolicy({
      contentSecurityPolicy: "default-src 'none'",
      session: harness.session,
      trustedMainDocumentUrl: 'http://localhost:5173/',
    });
    const originalHeaders = { Server: ['vite'] };
    const callback = vi.fn();
    harness.listener()({ resourceType, responseHeaders: originalHeaders, url }, callback);

    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith({ responseHeaders: originalHeaders });
  });

  it('clears the header hook idempotently', () => {
    const harness = createWebRequestHarness();
    const dispose = installDevelopmentContentSecurityPolicy({
      contentSecurityPolicy: "default-src 'none'",
      session: harness.session,
      trustedMainDocumentUrl: 'http://localhost:5173/',
    });

    dispose();
    dispose();
    expect(harness.onHeadersReceived).toHaveBeenCalledTimes(2);
    expect(harness.onHeadersReceived).toHaveBeenLastCalledWith(null);
  });

  it('rejects an unapproved trusted URL before installing a header hook', () => {
    const harness = createWebRequestHarness();

    expect(() =>
      installDevelopmentContentSecurityPolicy({
        contentSecurityPolicy: "default-src 'none'",
        session: harness.session,
        trustedMainDocumentUrl: 'http://localhost.evil:5173/',
      }),
    ).toThrow('not an approved loopback origin');
    expect(harness.onHeadersReceived).not.toHaveBeenCalled();
  });
});

describe('default-deny session policy', () => {
  it('denies permissions, devices, and downloads, then cleans up exactly once', () => {
    type PermissionCheck = (...arguments_: unknown[]) => boolean;
    type DeviceCheck = (...arguments_: unknown[]) => boolean;
    type PermissionRequest = (
      contents: unknown,
      permission: unknown,
      callback: (allowed: boolean) => void,
    ) => void;
    type DownloadListener = (event: { preventDefault(): void }) => void;

    let permissionCheck: PermissionCheck | null | undefined;
    let deviceCheck: DeviceCheck | null | undefined;
    let permissionRequest: PermissionRequest | null | undefined;
    let downloadListener: DownloadListener | undefined;
    const setPermissionCheckHandler = vi.fn((handler) => {
      permissionCheck = handler as PermissionCheck | null;
    });
    const setDevicePermissionHandler = vi.fn((handler) => {
      deviceCheck = handler as DeviceCheck | null;
    });
    const setPermissionRequestHandler = vi.fn((handler) => {
      permissionRequest = handler as PermissionRequest | null;
    });
    const on = vi.fn((_event, listener) => {
      downloadListener = listener as DownloadListener;
    });
    const removeListener = vi.fn();
    const rendererSession = {
      on,
      removeListener,
      setDevicePermissionHandler,
      setPermissionCheckHandler,
      setPermissionRequestHandler,
    } as unknown as Parameters<typeof installDefaultDenySessionPolicy>[0];

    const dispose = installDefaultDenySessionPolicy(rendererSession);
    expect(permissionCheck?.({}, 'camera', 'https://evil.test')).toBe(false);
    expect(deviceCheck?.({ deviceType: 'usb' })).toBe(false);
    const permissionCallback = vi.fn();
    permissionRequest?.({}, 'media', permissionCallback);
    expect(permissionCallback).toHaveBeenCalledWith(false);
    const downloadEvent = { preventDefault: vi.fn() };
    downloadListener?.(downloadEvent);
    expect(downloadEvent.preventDefault).toHaveBeenCalledOnce();

    dispose();
    dispose();
    expect(removeListener).toHaveBeenCalledOnce();
    expect(removeListener).toHaveBeenCalledWith('will-download', downloadListener);
    expect(setPermissionCheckHandler).toHaveBeenLastCalledWith(null);
    expect(setDevicePermissionHandler).toHaveBeenLastCalledWith(null);
    expect(setPermissionRequestHandler).toHaveBeenLastCalledWith(null);
  });
});

describe('default-deny WebContents policy', () => {
  type EventLike = { preventDefault(): void };
  type Listener = (...arguments_: never[]) => void;

  function createContentsHarness(): {
    close: ReturnType<typeof vi.fn>;
    contents: Parameters<typeof installDefaultDenyWebContentsPolicy>[0];
    handlers: Map<string, Listener>;
    removeListener: ReturnType<typeof vi.fn>;
    windowOpenHandler: () => (details: unknown) => unknown;
  } {
    const handlers = new Map<string, Listener>();
    let openHandler: ((details: unknown) => unknown) | undefined;
    const close = vi.fn();
    const removeListener = vi.fn((event: string, listener: Listener) => {
      if (handlers.get(event) === listener) handlers.delete(event);
    });
    const contents = {
      close,
      on: vi.fn((event: string, listener: Listener) => {
        handlers.set(event, listener);
      }),
      removeListener,
      setWindowOpenHandler: vi.fn((handler: (details: unknown) => unknown) => {
        openHandler = handler;
      }),
    } as unknown as Parameters<typeof installDefaultDenyWebContentsPolicy>[0];
    return {
      close,
      contents,
      handlers,
      removeListener,
      windowOpenHandler: () => {
        if (openHandler === undefined) throw new Error('Expected window-open handler');
        return openHandler;
      },
    };
  }

  it('denies navigation, frames, webviews, windows, and untrusted in-page changes', () => {
    const harness = createContentsHarness();
    const policy = createTrustedMainDocumentPolicy({ mode: 'production' });
    installDefaultDenyWebContentsPolicy(harness.contents, policy);

    for (const eventName of [
      'will-navigate',
      'will-frame-navigate',
      'will-redirect',
      'will-attach-webview',
    ]) {
      const preventDefault = vi.fn();
      const event: EventLike = { preventDefault };
      harness.handlers.get(eventName)?.(event as never);
      expect(preventDefault).toHaveBeenCalledOnce();
    }
    expect(harness.windowOpenHandler()({ url: 'https://evil.test' })).toEqual({ action: 'deny' });

    const inPage = harness.handlers.get('did-navigate-in-page');
    inPage?.({} as never, PRODUCTION_MAIN_DOCUMENT_URL as never, true as never);
    expect(harness.close).not.toHaveBeenCalled();
    inPage?.({} as never, `${PRODUCTION_MAIN_DOCUMENT_URL}#fragment` as never, true as never);
    inPage?.({} as never, PRODUCTION_MAIN_DOCUMENT_URL as never, false as never);
    expect(harness.close).toHaveBeenCalledTimes(2);
  });

  it('removes each installed listener exactly once', () => {
    const harness = createContentsHarness();
    const dispose = installDefaultDenyWebContentsPolicy(
      harness.contents,
      createTrustedMainDocumentPolicy({ mode: 'production' }),
    );
    const installed = new Map(harness.handlers);

    dispose();
    dispose();
    expect(harness.removeListener).toHaveBeenCalledTimes(5);
    for (const [event, listener] of installed) {
      expect(harness.removeListener).toHaveBeenCalledWith(event, listener);
    }
  });
});

describe('hardened BrowserWindow preferences', () => {
  it.each([
    ['production' as const, false],
    ['development' as const, true],
  ])('sets an explicit least-privilege %s profile', (mode, devTools) => {
    const rendererSession = {} as Session;
    const preloadPath = resolve(
      '/Applications/WritersBlock.app/Contents/Resources/app/preload.cjs',
    );

    expect(createHardenedWebPreferences({ mode, preloadPath, rendererSession })).toEqual({
      allowRunningInsecureContent: false,
      contextIsolation: true,
      devTools,
      enableWebSQL: false,
      experimentalFeatures: false,
      navigateOnDragDrop: false,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      plugins: false,
      preload: preloadPath,
      sandbox: true,
      session: rendererSession,
      webSecurity: true,
      webviewTag: false,
    });
  });
});
