import posthog, {
  type CaptureOptions,
  type PostHog,
  type PostHogConfig,
  type Properties,
} from 'posthog-js';

let client: PostHog | null = null;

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

  const apiHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

  const config: Partial<PostHogConfig> = {
    capture_pageview: false,
  };

  if (apiHost) {
    config.api_host = apiHost;
  }

  posthog.init(apiKey, config);
  client = posthog;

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
