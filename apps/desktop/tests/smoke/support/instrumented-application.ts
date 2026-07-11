import { readdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const INSTRUMENTED_ROOT = fileURLToPath(new URL('../../../release/instrumented/', import.meta.url));

async function findApplications(directory: string): Promise<string[]> {
  const applications: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (!entry.isDirectory()) continue;
    if (entry.name.endsWith('.app')) applications.push(path);
    else applications.push(...(await findApplications(path)));
  }
  return applications;
}

export async function findInstrumentedExecutable(): Promise<string> {
  if (process.platform !== 'darwin') {
    throw new Error('The WritersBlock desktop smoke is currently macOS-only.');
  }

  let applications: string[];
  try {
    applications = await findApplications(INSTRUMENTED_ROOT);
  } catch {
    throw new Error('Instrumented app not found. Run pnpm package:instrumented first.');
  }
  if (applications.length !== 1) {
    throw new Error(`Expected one instrumented WritersBlock.app, found ${applications.length}.`);
  }

  const application = applications[0];
  if (application === undefined || !application.endsWith('/WritersBlock.app')) {
    throw new Error('The instrumented package is not the expected WritersBlock.app.');
  }
  const executable = resolve(application, 'Contents/MacOS/WritersBlock');
  if (
    !executable.startsWith(resolve(INSTRUMENTED_ROOT) + '/') ||
    !(await stat(executable)).isFile()
  ) {
    throw new Error('The instrumented WritersBlock executable is missing or outside its profile.');
  }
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
