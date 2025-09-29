import { defineConfig } from 'vitest/config';
import promptCoreConfig from './packages/prompt-core/vitest.config';
import apiConfig from './packages/api/vitest.config';

export default defineConfig({
  projects: [promptCoreConfig, apiConfig],
});
