import { PostHog } from 'posthog-node';
import { createLogger } from '@writers-block/logger';

const logger = createLogger('api:analytics:posthog');

const defaultPosthogHost = 'https://us.i.posthog.com';

const apiKey = process.env.POSTHOG_API_KEY?.trim();
const host = process.env.POSTHOG_HOST?.trim() || defaultPosthogHost;

const client = apiKey ? new PostHog(apiKey, { host }) : undefined;

const normaliseDistinctId = (value: string | null | undefined): string => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  return 'anonymous';
};

type StorySparkAnalyticsEvent =
  | 'storySpark.generated'
  | 'storySpark.validation_failed'
  | 'storySpark.invalid_json'
  | 'storySpark.genre_not_found'
  | 'storySpark.plot_point_not_found'
  | 'storySpark.world_setting_not_found'
  | 'storySpark.generation_failed'
  | 'storySpark.history_persist_failed'
  | 'storySpark.history_updated'
  | 'storySpark.history_listed'
  | 'storySpark.history_query_failed'
  | 'storySpark.history_query_invalid'
  | 'storySpark.history_viewed'
  | 'storySpark.history_not_found';

type PromptAnalyticsEventLegacy =
  | 'prompt.generated'
  | 'prompt.validation_failed'
  | 'prompt.invalid_json'
  | 'prompt.genre_not_found'
  | 'prompt.plot_point_not_found'
  | 'prompt.world_setting_not_found'
  | 'prompt.generation_failed'
  | 'prompt.history_persist_failed'
  | 'prompt.history_updated'
  | 'prompt.history_listed'
  | 'prompt.history_query_failed'
  | 'prompt.history_query_invalid';

export type PromptAnalyticsEvent =
  | StorySparkAnalyticsEvent
  | PromptAnalyticsEventLegacy
  | 'session.save_succeeded'
  | 'session.save_failed'
  | 'session.save_invalid'
  | 'session.load_succeeded'
  | 'session.load_invalid'
  | 'session.load_not_found'
  | 'session.load_failure'
  | 'session.load_last_succeeded'
  | 'session.load_last_invalid'
  | 'session.load_last_not_found'
  | 'session.load_last_failure'
  | 'session.list_succeeded'
  | 'session.list_failure'
  | 'brainDump.evaluate.success'
  | 'brainDump.evaluate.failure';

export interface CapturePromptEventInput {
  event: PromptAnalyticsEvent;
  distinctId?: string | null;
  properties?: Record<string, unknown>;
}

export const capturePromptEvent = ({
  event,
  distinctId,
  properties,
}: CapturePromptEventInput): void => {
  if (!client) {
    return;
  }

  try {
    client.capture({
      event,
      distinctId: normaliseDistinctId(distinctId),
      properties,
    });
  } catch (error) {
    logger.warn('Failed to capture PostHog event', {
      event,
      error: error instanceof Error ? error.message : error,
    });
  }
};

export const shutdownPosthog = async (): Promise<void> => {
  if (!client) {
    return;
  }

  try {
    await client.shutdown();
  } catch (error) {
    logger.warn('Failed to shutdown PostHog client', {
      error: error instanceof Error ? error.message : error,
    });
  }
};
