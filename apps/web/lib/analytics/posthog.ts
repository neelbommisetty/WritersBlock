import posthog, {
  type CaptureOptions,
  type PostHog,
  type PostHogConfig,
  type Properties,
} from 'posthog-js';

let client: PostHog | null = null;

const resolveConfig = (): Partial<PostHogConfig> => {
  const config: Partial<PostHogConfig> = {
    capture_pageview: true,
    capture_pageleave: 'if_capture_pageview',
    autocapture: true,
  };

  const apiHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (apiHost) {
    config.api_host = apiHost;
  }

  return config;
};

export function initPosthog(): PostHog | null {
  if (client) {
    return client;
  }

  if (typeof window === 'undefined') {
    return null;
  }

  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!apiKey) {
    return null;
  }

  client = posthog.init(apiKey, resolveConfig());

  return client;
}

export function getPosthog(): PostHog | null {
  return client;
}

export function capturePosthogEvent(
  eventName: string,
  properties?: Properties,
  options?: CaptureOptions,
): void {
  const analytics = client ?? initPosthog();

  if (!analytics) {
    return;
  }

  analytics.capture(eventName, properties, options);
}

type PageViewCapablePosthog = PostHog & {
  pageview?: (properties?: Properties) => void;
};

export function capturePageview(properties?: Properties): void {
  const analytics = client ?? initPosthog();

  if (!analytics) {
    return;
  }

  const pageviewMethod = (analytics as PageViewCapablePosthog).pageview;

  if (typeof pageviewMethod === 'function') {
    pageviewMethod.call(analytics, properties);
    return;
  }

  analytics.capture('$pageview', properties);
}

type ExceptionCapablePosthog = PostHog & {
  captureException?: (error: unknown, additionalProperties?: Properties) => void;
};

const safeStringify = (value: unknown): string | null => {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (!value) {
    return null;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return '[unserializable]';
  }
};

const normalizeError = (error: unknown) => {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ?? null,
    };
  }

  const serialized = safeStringify(error);

  return {
    name: 'UnknownError',
    message: serialized ?? 'Unknown error',
    stack: null,
  };
};

export function captureException(error: unknown, properties?: Properties): void {
  const analytics = client ?? initPosthog();

  if (!analytics) {
    return;
  }

  const exceptionMethod = (analytics as ExceptionCapablePosthog).captureException;

  if (typeof exceptionMethod === 'function') {
    exceptionMethod.call(analytics, error, properties);
    return;
  }

  const payload: Properties = { ...(properties ?? {}) };
  const normalized = normalizeError(error);

  payload.error_name = normalized.name;
  payload.error_message = normalized.message;

  if (normalized.stack) {
    payload.error_stack = normalized.stack;
  }

  analytics.capture('app.exception', payload);
}
