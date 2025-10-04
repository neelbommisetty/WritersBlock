import { defineConfig } from 'vitest/config';
import aiCoreConfig from './libs/ai-core/vitest.config';
import aiProvidersConfig from './libs/ai-providers/vitest.config';
import promptCoreConfig from './packages/prompt-core/vitest.config';
import apiConfig from './packages/api/vitest.config';

export default defineConfig({
  projects: [aiCoreConfig, aiProvidersConfig, promptCoreConfig, apiConfig],
});
