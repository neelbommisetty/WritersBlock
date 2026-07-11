import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { findPackagedApplication } from '../../support/packaged-application.js';

const INSTRUMENTED_ROOT = fileURLToPath(new URL('../../../release/instrumented/', import.meta.url));

export async function findInstrumentedExecutable(): Promise<string> {
  const { executable } = await findPackagedApplication({
    missingHelp: 'Instrumented app not found. Run pnpm package:instrumented first.',
    profileName: 'instrumented desktop smoke',
    root: INSTRUMENTED_ROOT,
  });
  return executable;
}

export function findPlaywrightElectronLoader(): string {
  const require = createRequire(import.meta.url);
  const playwrightEntry = require.resolve('playwright');
  const corePackage = require.resolve('playwright-core/package.json', {
    paths: [playwrightEntry],
  });
  return join(dirname(corePackage), 'lib/server/electron/loader.js');
}
