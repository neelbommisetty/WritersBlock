import { parseDevelopmentRendererUrl, PRODUCTION_RENDERER_ORIGIN } from './renderer-policy.js';

export const PRODUCTION_MAIN_DOCUMENT_URL = `${PRODUCTION_RENDERER_ORIGIN}/index.html` as const;

export type TrustedMainDocumentEnvironment =
  | { readonly mode: 'production' }
  | { readonly developmentUrl: string; readonly mode: 'development' };

export interface TrustedMainDocumentPolicy {
  readonly mode: TrustedMainDocumentEnvironment['mode'];
  readonly trustedMainDocumentUrl: string;
  allowsExternalProtocol(url: string): boolean;
  allowsNavigation(url: string): boolean;
  allowsNewWindow(url: string): boolean;
  allowsPermission(permission: string): boolean;
  allowsSubframe(url: string): boolean;
  isTrustedMainDocument(url: string): boolean;
}

export interface SenderFrameLike {
  readonly url: string;
}

export interface SenderWebContentsLike {
  readonly mainFrame: SenderFrameLike | null;
  isDestroyed(): boolean;
}

export interface SenderEventLike {
  readonly sender: unknown;
  readonly senderFrame: unknown;
}

export function createTrustedMainDocumentPolicy(
  environment: TrustedMainDocumentEnvironment,
): TrustedMainDocumentPolicy {
  let trustedMainDocumentUrl: string;
  if (environment.mode === 'production') {
    trustedMainDocumentUrl = PRODUCTION_MAIN_DOCUMENT_URL;
  } else {
    const developmentUrl = parseDevelopmentRendererUrl(environment.developmentUrl);
    if (developmentUrl === null) {
      throw new TypeError('The development renderer URL is not an approved loopback origin.');
    }
    trustedMainDocumentUrl = developmentUrl.href;
  }

  return Object.freeze({
    mode: environment.mode,
    trustedMainDocumentUrl,
    allowsExternalProtocol: () => false,
    // The application performs its one initial load directly. Renderer-driven
    // navigation is never needed, including navigation back to the trusted URL.
    allowsNavigation: () => false,
    allowsNewWindow: () => false,
    allowsPermission: () => false,
    allowsSubframe: () => false,
    isTrustedMainDocument: (url: string) => url === trustedMainDocumentUrl,
  });
}

export function isAuthorizedApplicationSender(
  event: SenderEventLike,
  currentWebContents: SenderWebContentsLike | null | undefined,
  policy: TrustedMainDocumentPolicy,
): boolean {
  try {
    if (currentWebContents === null || currentWebContents === undefined) return false;
    if (currentWebContents.isDestroyed()) return false;

    const mainFrame = currentWebContents.mainFrame;
    return (
      mainFrame !== null &&
      event.sender === currentWebContents &&
      event.senderFrame === mainFrame &&
      policy.isTrustedMainDocument(mainFrame.url)
    );
  } catch {
    return false;
  }
}
