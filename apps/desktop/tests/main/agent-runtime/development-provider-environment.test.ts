import { describe, expect, it, vi } from 'vitest';

import { loadDevelopmentProviderEnvironment } from '../../../src/main/agent-runtime/development-provider-environment.js';

describe('development provider environment', () => {
  it('loads only the fixed repository env path for non-packaged main startup', () => {
    const loadEnvFile = vi.fn<(path: string) => void>();

    expect(
      loadDevelopmentProviderEnvironment({
        appPath: '/workspace/WritersBlock/apps/desktop',
        isPackaged: false,
        loadEnvFile,
      }),
    ).toBe(true);
    expect(loadEnvFile).toHaveBeenCalledWith('/workspace/WritersBlock/.env.local');
  });

  it('never reads a repository env file in a packaged app and contains missing files', () => {
    const packagedLoader = vi.fn<(path: string) => void>();
    expect(
      loadDevelopmentProviderEnvironment({
        appPath: '/Applications/WritersBlock.app/Contents/Resources/app.asar',
        isPackaged: true,
        loadEnvFile: packagedLoader,
      }),
    ).toBe(false);
    expect(packagedLoader).not.toHaveBeenCalled();

    expect(
      loadDevelopmentProviderEnvironment({
        appPath: '/workspace/WritersBlock/apps/desktop',
        isPackaged: false,
        loadEnvFile() {
          throw new Error('/private/path should stay contained');
        },
      }),
    ).toBe(false);
  });
});
