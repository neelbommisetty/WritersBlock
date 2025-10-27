import { defineConfig } from 'vitest/config';
import aiCoreConfig from './libs/ai-core/vitest.config';
import aiProvidersConfig from './libs/ai-providers/vitest.config';
import storySparkGeneratorConfig from './packages/story-spark-generator/vitest.config';
import apiConfig from './apps/api/vitest.config';

export default defineConfig({
  projects: [aiCoreConfig, aiProvidersConfig, storySparkGeneratorConfig, apiConfig],
});
