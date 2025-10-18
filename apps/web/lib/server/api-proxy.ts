import { createLogger } from '@writers-block/logger';

const logger = createLogger('web:server:api-proxy');
const DEFAULT_BASE_URL = 'http://localhost:4000';

const resolveBaseUrl = () => {
  const candidate = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!candidate || candidate.trim().length === 0) {
    return new URL(DEFAULT_BASE_URL);
  }

  try {
    return new URL(candidate);
  } catch (error) {
    logger.warn('Invalid NEXT_PUBLIC_API_BASE_URL provided; falling back to default', {
      error,
    });
    return new URL(DEFAULT_BASE_URL);
  }
};

const API_BASE_URL = resolveBaseUrl();

const buildUrl = (pathname: string) => {
  const normalisedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return new URL(normalisedPath, API_BASE_URL);
};

export type ProxyInit = Omit<RequestInit, 'body'> & {
  readonly body?: BodyInit | null;
  readonly authToken?: string;
};

export const proxyRequest = async <TResponse>(pathname: string, init?: ProxyInit) => {
  const target = buildUrl(pathname);
  const { authToken, headers: initHeaders, next: initNext, body, ...rest } = init ?? {};
  const method =
    typeof rest.method === 'string' && rest.method.length > 0 ? rest.method.toUpperCase() : 'GET';

  const headers = new Headers(initHeaders ?? {});

  if (!headers.has('accept')) {
    headers.set('accept', 'application/json');
  }

  if (authToken) {
    headers.set('authorization', `Bearer ${authToken}`);
  }

  let response: Response;

  try {
    response = await fetch(target, {
      ...rest,
      headers,
      body,
      next: { revalidate: 0, ...(initNext ?? {}) },
    });
  } catch (error) {
    logger.error('Proxy request failed before receiving a response', {
      error,
      pathname,
      target: target.toString(),
      method,
    });
    throw error;
  }

  const text = await response.text();
  let payload: unknown = null;

  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch (error) {
      logger.warn('Failed to parse API response as JSON', {
        error,
        pathname,
        target: target.toString(),
        method,
        status: response.status,
      });
      payload = text;
    }
  }

  if (!response.ok) {
    logger.error('Proxy request received non-success response', {
      pathname,
      target: target.toString(),
      method,
      status: response.status,
      payload,
    });
    return {
      ok: false as const,
      status: response.status,
      payload,
    };
  }

  return {
    ok: true as const,
    status: response.status,
    payload: payload as TResponse,
  };
};

export const proxyJson = async <TResponse>(pathname: string, init?: ProxyInit) => {
  const result = await proxyRequest<TResponse>(pathname, init);

  if (!result.ok) {
    throw Object.assign(new Error('Request to API failed'), {
      status: result.status,
      payload: result.payload,
    });
  }

  return result.payload;
};
