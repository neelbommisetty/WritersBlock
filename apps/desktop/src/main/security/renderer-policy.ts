import { isAbsolute, relative, resolve, sep } from 'node:path';

export const PRODUCTION_RENDERER_ORIGIN = 'writersblock://app' as const;
export const DEVELOPMENT_CSP_NONCE = 'd3JpdGVyc2Jsb2NrLWRldmVsb3BtZW50' as const;

const PRODUCTION_ASSET_URL_PATTERN = /^writersblock:\/\/app(\/[^?#]*)?$/;
const DEVELOPMENT_URL_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1):([1-9][0-9]{0,4})(\/)?$/;
const SAFE_ASSET_SEGMENT_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

export type RendererPolicyEnvironment =
  | { readonly mode: 'production' }
  | { readonly developmentUrl: string; readonly mode: 'development' };

function decodeAssetSegment(rawSegment: string): string | null {
  let decoded = rawSegment;

  // Decode until stable so double-encoded traversal and separators cannot be
  // hidden from the segment checks below. Each successful decoding pass that
  // changes the value consumes at least one escape, so the input length is a
  // strict upper bound on useful passes.
  for (let pass = 0; pass <= rawSegment.length; pass += 1) {
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      return null;
    }
    if (next === decoded) break;
    decoded = next;
  }

  if (
    decoded === '.' ||
    decoded === '..' ||
    decoded.includes('%') ||
    !SAFE_ASSET_SEGMENT_PATTERN.test(decoded)
  ) {
    return null;
  }

  return decoded;
}

/**
 * Resolves an application asset without allowing the request URL to escape
 * the supplied, absolute renderer build root. The production renderer emits
 * controlled ASCII asset names, so unsupported filename characters fail
 * closed instead of expanding the protocol surface.
 */
export function resolveProductionRendererAsset(
  requestUrl: string,
  rendererRoot: string,
): string | null {
  if (!isAbsolute(rendererRoot)) return null;

  const match = PRODUCTION_ASSET_URL_PATTERN.exec(requestUrl);
  if (match === null || match[0] !== requestUrl) return null;

  const rawPath = match[1] ?? '/';
  const rawSegments = rawPath === '/' ? ['index.html'] : rawPath.slice(1).split('/');
  if (rawSegments.some((segment) => segment.length === 0)) return null;

  const segments: string[] = [];
  for (const rawSegment of rawSegments) {
    const decoded = decodeAssetSegment(rawSegment);
    if (decoded === null) return null;
    segments.push(decoded);
  }

  const absoluteRoot = resolve(rendererRoot);
  const assetPath = resolve(absoluteRoot, ...segments);
  const relativePath = relative(absoluteRoot, assetPath);
  if (
    relativePath === '' ||
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    return null;
  }

  return assetPath;
}

/**
 * Accepts only the explicit loopback HTTP origin used by the Vite development
 * server. A root slash is equivalent to no path; every other URL component is
 * rejected before URL normalization can hide it.
 */
export function parseDevelopmentRendererUrl(input: string): URL | null {
  const match = DEVELOPMENT_URL_PATTERN.exec(input);
  if (match === null || match[0] !== input) return null;

  const port = Number(match[2]);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) return null;

  try {
    const parsed = new URL(input);
    if (
      parsed.protocol !== 'http:' ||
      (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.pathname !== '/' ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function serializePolicy(directives: Readonly<Record<string, readonly string[]>>): string {
  return Object.entries(directives)
    .map(([directive, sources]) => `${directive} ${sources.join(' ')}`)
    .join('; ');
}

/** Creates the renderer CSP. Invalid development URLs fail closed by throwing. */
export function createRendererContentSecurityPolicy(
  environment: RendererPolicyEnvironment,
): string {
  const commonDirectives: Record<string, readonly string[]> = {
    'base-uri': ["'none'"],
    'default-src': ["'none'"],
    'font-src': ["'self'"],
    'form-action': ["'none'"],
    'frame-ancestors': ["'none'"],
    'frame-src': ["'none'"],
    'img-src': ["'self'", 'data:'],
    'manifest-src': ["'none'"],
    'media-src': ["'none'"],
    'object-src': ["'none'"],
    'worker-src': ["'none'"],
  };

  if (environment.mode === 'production') {
    return serializePolicy({
      ...commonDirectives,
      'connect-src': ["'none'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
    });
  }

  const developmentUrl = parseDevelopmentRendererUrl(environment.developmentUrl);
  if (developmentUrl === null) {
    throw new TypeError('The development renderer URL is not an approved loopback origin.');
  }

  const developmentOrigin = developmentUrl.origin;
  const websocketOrigin = developmentOrigin.replace(/^http:/, 'ws:');
  return serializePolicy({
    ...commonDirectives,
    'connect-src': ["'self'", developmentOrigin, websocketOrigin],
    'script-src': ["'self'", developmentOrigin, `'nonce-${DEVELOPMENT_CSP_NONCE}'`],
    // Vite injects development-only style elements during hot replacement.
    'style-src': ["'self'", developmentOrigin, "'unsafe-inline'"],
  });
}
