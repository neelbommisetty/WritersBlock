import { resolve } from 'node:path';

export interface DevelopmentProviderEnvironmentOptions {
  readonly appPath: string;
  readonly isPackaged: boolean;
  readonly loadEnvFile?: (path: string) => void;
}

/** Loads the ignored repository env file only for local Electron development. */
export function loadDevelopmentProviderEnvironment({
  appPath,
  isPackaged,
  loadEnvFile = (path) => process.loadEnvFile(path),
}: DevelopmentProviderEnvironmentOptions): boolean {
  if (isPackaged) return false;
  try {
    loadEnvFile(resolve(appPath, '../..', '.env.local'));
    return true;
  } catch {
    // Offline project workflows remain available when local provider configuration is absent.
    return false;
  }
}
