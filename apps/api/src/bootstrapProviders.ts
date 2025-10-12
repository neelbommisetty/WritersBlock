import { setAnthropicDefaults, setOpenAIDefaults } from '@writers-block/ai-providers';
import { createLogger } from '@writers-block/logger';

const logger = createLogger('api:providers');

export const configureProviderDefaults = (): void => {
  const { OPENAI_API_KEY, ANTHROPIC_API_KEY } = process.env;

  if (OPENAI_API_KEY) {
    setOpenAIDefaults({ apiKey: OPENAI_API_KEY });
    logger.info('Configured OpenAI defaults from environment');
  } else {
    logger.warn('OPENAI_API_KEY was not provided; OpenAI models will remain unavailable.');
  }

  if (ANTHROPIC_API_KEY) {
    setAnthropicDefaults({ apiKey: ANTHROPIC_API_KEY });
    logger.info('Configured Anthropic defaults from environment');
  } else {
    logger.warn('ANTHROPIC_API_KEY was not provided; Anthropic models will remain unavailable.');
  }
};
