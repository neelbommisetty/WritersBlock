import { parseDevelopmentRendererUrl, PRODUCTION_RENDERER_ORIGIN } from './renderer-policy.js';

export const PRODUCTION_MAIN_DOCUMENT_URL = `${PRODUCTION_RENDERER_ORIGIN}/index.html` as const;

export type TrustedMainDocumentEnvironment =
  | { readonly mode: 'production' }
  | { readonly developmentUrl: string; readonly mode: 'development' };

export interface TrustedMainDocumentPolicy {
  readonly mode: TrustedMainDocumentEnvironment['mode'];
  readonly trustedMainDocumentUrl: string;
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
