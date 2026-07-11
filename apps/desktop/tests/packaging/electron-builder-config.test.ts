import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

interface BuilderProfile {
  readonly directories: { readonly output: string };
  readonly electronFuses: Record<string, boolean>;
  readonly extends: string;
}

interface BaseBuilderConfig {
  readonly appId: string;
  readonly asar: boolean;
  readonly files: readonly string[];
  readonly mac: {
    readonly gatekeeperAssess: boolean;
    readonly hardenedRuntime: boolean;
    readonly identity: null;
    readonly target: string;
  };
  readonly npmRebuild: boolean;
  readonly productName: string;
}

async function readConfig<T>(filename: string): Promise<T> {
  const contents = await readFile(new URL(`../../${filename}`, import.meta.url), 'utf8');
  return JSON.parse(contents) as T;
}

describe('electron-builder package profiles', () => {
  it('uses an explicit unsigned macOS-first ASAR base', async () => {
    const config = await readConfig<BaseBuilderConfig>('electron-builder.base.json');

    expect(config).toMatchObject({
      appId: 'com.neelbommisetty.writersblock',
      asar: true,
      files: ['dist/**/*', 'package.json'],
      mac: {
        gatekeeperAssess: false,
        hardenedRuntime: false,
        identity: null,
        target: 'dir',
      },
      npmRebuild: false,
      productName: 'WritersBlock',
    });
    expect(JSON.stringify(config)).not.toContain('publish');
    expect(JSON.stringify(config)).not.toContain('update');
  });

  it('keeps instrumented and hardened fuses identical except for CLI inspection', async () => {
    const instrumented = await readConfig<BuilderProfile>('electron-builder.instrumented.json');
    const hardened = await readConfig<BuilderProfile>('electron-builder.release.json');

    expect(instrumented.extends).toBe('./electron-builder.base.json');
    expect(hardened.extends).toBe('./electron-builder.base.json');
    expect(instrumented.directories.output).toBe('release/instrumented');
    expect(hardened.directories.output).toBe('release/hardened');
    expect(instrumented.electronFuses.enableNodeCliInspectArguments).toBe(true);
    expect(hardened.electronFuses.enableNodeCliInspectArguments).toBe(false);

    const reviewedInstrumentedFuses = {
      ...instrumented.electronFuses,
      enableNodeCliInspectArguments: false,
    };
    expect(reviewedInstrumentedFuses).toEqual(hardened.electronFuses);
    expect(hardened.electronFuses).toMatchObject({
      enableCookieEncryption: true,
      enableEmbeddedAsarIntegrityValidation: true,
      enableNodeOptionsEnvironmentVariable: false,
      grantFileProtocolExtraPrivileges: false,
      loadBrowserProcessSpecificV8Snapshot: false,
      onlyLoadAppFromAsar: true,
      resetAdHocDarwinSignature: true,
      runAsNode: false,
    });
  });
});
