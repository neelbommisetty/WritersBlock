import { pathToFileURL } from 'node:url';

import type {
  Event as ElectronEvent,
  Protocol,
  Session,
  WebContents,
  WebPreferences,
} from 'electron';

import {
  createRendererContentSecurityPolicy,
  parseDevelopmentRendererUrl,
  resolveProductionRendererAsset,
} from './renderer-policy.js';
import {
  createTrustedMainDocumentPolicy,
  type TrustedMainDocumentPolicy,
} from './web-contents-policy.js';

export const WRITERS_BLOCK_SCHEME = 'writersblock' as const;
export const RENDERER_SESSION_PARTITION = 'writersblock:renderer' as const;

export type ActiveRendererEnvironment = {
  readonly contentSecurityPolicy: string;
  readonly entryUrl: string;
  readonly mode: 'development' | 'production';
  readonly policy: TrustedMainDocumentPolicy;
};

export function createActiveRendererEnvironment(options: {
  developmentUrl?: string;
  isPackaged: boolean;
}): ActiveRendererEnvironment {
  if (options.isPackaged || options.developmentUrl === undefined) {
    const policy = createTrustedMainDocumentPolicy({ mode: 'production' });
    return Object.freeze({
      contentSecurityPolicy: createRendererContentSecurityPolicy({ mode: 'production' }),
      entryUrl: policy.trustedMainDocumentUrl,
      mode: 'production',
      policy,
    });
  }

  const developmentUrl = parseDevelopmentRendererUrl(options.developmentUrl);
  if (developmentUrl === null) {
    throw new TypeError('The development renderer URL is not an approved loopback origin.');
  }
  const policy = createTrustedMainDocumentPolicy({
    developmentUrl: developmentUrl.href,
    mode: 'development',
  });
  return Object.freeze({
    contentSecurityPolicy: createRendererContentSecurityPolicy({
      developmentUrl: developmentUrl.href,
      mode: 'development',
    }),
    entryUrl: policy.trustedMainDocumentUrl,
    mode: 'development',
    policy,
  });
}

export function registerWritersBlockSchemePrivileges(
  protocolModule: Pick<Protocol, 'registerSchemesAsPrivileged'>,
): void {
  protocolModule.registerSchemesAsPrivileged([
    {
      privileges: { codeCache: true, secure: true, standard: true },
      scheme: WRITERS_BLOCK_SCHEME,
    },
  ]);
}

function secureResponse(
  body: BodyInit | null,
  contentSecurityPolicy: string,
  init: ResponseInit,
): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Security-Policy', contentSecurityPolicy);
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(body, { ...init, headers });
}

export function installProductionProtocol(options: {
  contentSecurityPolicy: string;
  fetchFile(url: string): Promise<Response>;
  protocol: Pick<Protocol, 'handle' | 'unhandle'>;
  rendererRoot: string;
}): () => void {
  options.protocol.handle(WRITERS_BLOCK_SCHEME, async (request) => {
    if (request.method !== 'GET') {
      return secureResponse(null, options.contentSecurityPolicy, { status: 405 });
    }
    const assetPath = resolveProductionRendererAsset(request.url, options.rendererRoot);
    if (assetPath === null) {
      return secureResponse(null, options.contentSecurityPolicy, { status: 404 });
    }
    try {
      const fileResponse = await options.fetchFile(pathToFileURL(assetPath).href);
      return secureResponse(fileResponse.body, options.contentSecurityPolicy, {
        headers: fileResponse.headers,
        status: fileResponse.status,
        statusText: fileResponse.statusText,
      });
    } catch {
      return secureResponse(null, options.contentSecurityPolicy, { status: 404 });
    }
  });

  let installed = true;
  return () => {
    if (!installed) return;
    installed = false;
    options.protocol.unhandle(WRITERS_BLOCK_SCHEME);
  };
}

export function installDevelopmentContentSecurityPolicy(options: {
  contentSecurityPolicy: string;
  session: Pick<Session, 'webRequest'>;
  trustedMainDocumentUrl: string;
}): () => void {
  const trustedUrl = parseDevelopmentRendererUrl(options.trustedMainDocumentUrl);
  if (trustedUrl === null) {
    throw new TypeError('The development renderer URL is not an approved loopback origin.');
  }
  options.session.webRequest.onHeadersReceived(
    { urls: [`${trustedUrl.origin}/*`] },
    (details, callback) => {
      if (details.resourceType !== 'mainFrame' || details.url !== trustedUrl.href) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }
      const responseHeaders = Object.fromEntries(
        Object.entries(details.responseHeaders ?? {}).filter(
          ([name]) => name.toLowerCase() !== 'content-security-policy',
        ),
      );
      responseHeaders['Content-Security-Policy'] = [options.contentSecurityPolicy];
      responseHeaders['X-Content-Type-Options'] = ['nosniff'];
      callback({ responseHeaders });
    },
  );

  let installed = true;
  return () => {
    if (!installed) return;
    installed = false;
    options.session.webRequest.onHeadersReceived(null);
  };
}

export function installDefaultDenySessionPolicy(
  rendererSession: Pick<
    Session,
    | 'on'
    | 'removeListener'
    | 'setDevicePermissionHandler'
    | 'setPermissionCheckHandler'
    | 'setPermissionRequestHandler'
  >,
): () => void {
  rendererSession.setPermissionCheckHandler(() => false);
  rendererSession.setDevicePermissionHandler(() => false);
  rendererSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  const denyDownload = (event: ElectronEvent): void => event.preventDefault();
  rendererSession.on('will-download', denyDownload);

  let installed = true;
  return () => {
    if (!installed) return;
    installed = false;
    rendererSession.removeListener('will-download', denyDownload);
    rendererSession.setPermissionCheckHandler(null);
    rendererSession.setDevicePermissionHandler(null);
    rendererSession.setPermissionRequestHandler(null);
  };
}

export function installDefaultDenyWebContentsPolicy(
  contents: Pick<WebContents, 'close' | 'on' | 'removeListener' | 'setWindowOpenHandler'>,
  policy: TrustedMainDocumentPolicy,
): () => void {
  const denyNavigation = (event: ElectronEvent): void => event.preventDefault();
  const denyInPageNavigation = (_event: ElectronEvent, url: string, isMainFrame: boolean): void => {
    if (!isMainFrame || !policy.isTrustedMainDocument(url)) contents.close();
  };
  contents.on('will-navigate', denyNavigation);
  contents.on('will-frame-navigate', denyNavigation);
  contents.on('will-redirect', denyNavigation);
  contents.on('will-attach-webview', denyNavigation);
  contents.on('did-navigate-in-page', denyInPageNavigation);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  let installed = true;
  return () => {
    if (!installed) return;
    installed = false;
    contents.removeListener('will-navigate', denyNavigation);
    contents.removeListener('will-frame-navigate', denyNavigation);
    contents.removeListener('will-redirect', denyNavigation);
    contents.removeListener('will-attach-webview', denyNavigation);
    contents.removeListener('did-navigate-in-page', denyInPageNavigation);
  };
}

export function createHardenedWebPreferences(options: {
  mode: ActiveRendererEnvironment['mode'];
  preloadPath: string;
  rendererSession: Session;
}): WebPreferences {
  return {
    allowRunningInsecureContent: false,
    contextIsolation: true,
    devTools: options.mode === 'development',
    enableWebSQL: false,
    experimentalFeatures: false,
    navigateOnDragDrop: false,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    plugins: false,
    preload: options.preloadPath,
    sandbox: true,
    session: options.rendererSession,
    webSecurity: true,
    webviewTag: false,
  };
}
