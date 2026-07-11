import { execFile, spawn } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  FuseState,
  FuseV1Options,
  FuseVersion,
  getCurrentFuseWire,
  type FuseConfig,
} from '@electron/fuses';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { JsonLinesEventCollector } from '../smoke/support/json-lines.js';
import { sanitizedLaunchEnvironment } from '../support/launch-environment.js';
import { findPackagedApplication } from '../support/packaged-application.js';

const execFileAsync = promisify(execFile);
const HARDENED_ROOT = fileURLToPath(new URL('../../release/hardened/', import.meta.url));
const AsarIntegritySchema = z.record(
  z.string(),
  z.object({
    algorithm: z.literal('SHA256'),
    hash: z.string().regex(/^[a-f0-9]{64}$/),
  }),
);

async function findHardenedApplication(): Promise<{ application: string; executable: string }> {
  return await findPackagedApplication({
    missingHelp: 'Hardened app not found. Run pnpm package:release first.',
    profileName: 'hardened release',
    root: HARDENED_ROOT,
  });
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

describe('hardened desktop release', () => {
  it('contains only the reviewed ASAR and fuse profile', async () => {
    const { application, executable } = await findHardenedApplication();
    const resources = join(application, 'Contents/Resources');

    expect((await stat(join(resources, 'app.asar'))).isFile()).toBe(true);
    expect(await pathExists(join(resources, 'app'))).toBe(false);
    expect(await pathExists(join(resources, 'app.asar.unpacked'))).toBe(false);

    const fuses = await getCurrentFuseWire(executable);
    expect(fuses).toMatchObject({
      [FuseV1Options.RunAsNode]: FuseState.DISABLE,
      [FuseV1Options.EnableCookieEncryption]: FuseState.ENABLE,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: FuseState.DISABLE,
      [FuseV1Options.EnableNodeCliInspectArguments]: FuseState.DISABLE,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: FuseState.ENABLE,
      [FuseV1Options.OnlyLoadAppFromAsar]: FuseState.ENABLE,
      [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: FuseState.DISABLE,
      [FuseV1Options.GrantFileProtocolExtraPrivileges]: FuseState.DISABLE,
      [FuseV1Options.WasmTrapHandlers]: FuseState.ENABLE,
      version: FuseVersion.V1,
    } satisfies Partial<FuseConfig<FuseState>>);

    const { stdout } = await execFileAsync('plutil', [
      '-extract',
      'ElectronAsarIntegrity',
      'json',
      '-o',
      '-',
      join(application, 'Contents/Info.plist'),
    ]);
    const integrity = AsarIntegritySchema.parse(JSON.parse(stdout) as unknown);
    expect(integrity['Resources/app.asar']).toBeDefined();

    const rootEntries = await readdir(HARDENED_ROOT, { recursive: true });
    expect(rootEntries.some((entry) => /^latest.*\.ya?ml$/i.test(entry))).toBe(false);
  });

  it('natively reaches startup-ready and exits cleanly on termination', async () => {
    const { executable } = await findHardenedApplication();
    const child = spawn(executable, [], {
      cwd: dirname(executable),
      env: sanitizedLaunchEnvironment(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const collector = new JsonLinesEventCollector(child.stdout);
    let exited = false;

    try {
      await expect(
        collector.waitForEvent((event) => event.event === 'desktop.startup.succeeded', 10_000),
      ).resolves.toMatchObject({
        event: 'desktop.startup.succeeded',
        method: 'BOOT',
        outcome: 'success',
        route: 'desktop:startup',
      });

      const exitPromise = new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
      }>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error('Hardened application did not terminate in time.')),
          10_000,
        );
        child.once('exit', (code, signal) => {
          clearTimeout(timeout);
          resolve({ code, signal });
        });
      });
      expect(child.kill('SIGTERM')).toBe(true);
      const { code, signal } = await exitPromise;
      exited = true;
      expect(code).toBe(0);
      expect(signal).toBeNull();
    } finally {
      collector.close();
      if (!exited) child.kill('SIGKILL');
    }
  });
});
