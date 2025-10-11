import { setAnthropicDefaults, setOpenAIDefaults } from '@writers-block/ai-providers';

export const configureProviderDefaults = (): void => {
  const { OPENAI_API_KEY, ANTHROPIC_API_KEY } = process.env;

  if (OPENAI_API_KEY) {
    setOpenAIDefaults({ apiKey: OPENAI_API_KEY });
  }

  if (ANTHROPIC_API_KEY) {
    setAnthropicDefaults({ apiKey: ANTHROPIC_API_KEY });
  }
};
