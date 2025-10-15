import { defineConfig } from 'vitest/config';
import aiCoreConfig from './libs/ai-core/vitest.config';
import aiProvidersConfig from './libs/ai-providers/vitest.config';
import storyPromptGeneratorConfig from './packages/story-prompt-generator/vitest.config';
import apiConfig from './apps/api/vitest.config';
import webConfig from './apps/web/vitest.config';

export default defineConfig({
  projects: [aiCoreConfig, aiProvidersConfig, storyPromptGeneratorConfig, apiConfig, webConfig],
});
