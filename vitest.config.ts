import { defineConfig } from 'vitest/config';
import promptCoreConfig from './packages/prompt-core/vitest.config';

export default defineConfig({
  projects: [promptCoreConfig],
});
