import { resolve } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const rendererFile = resolve(root, 'apps/desktop/src/renderer/environment.assertion.ts');

describe('renderer ESLint boundary', () => {
  it('rejects privileged imports and globals without a disk fixture', async () => {
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: resolve(root, 'eslint.config.js'),
    });
    const [result] = await eslint.lintText(
      [
        "import 'electron';",
        "import 'node:fs/promises';",
        "import 'fs';",
        "import '../main/index.js';",
        "export { createDesktopBridge } from '../preload/desktop-bridge.js';",
        "import '../../../main/index.js';",
        "export * from '../../../preload/desktop-bridge.js';",
        "import 'apps/desktop/src/main/index.js';",
        "export * from 'apps/desktop/src/preload/desktop-bridge.js';",
        "import '../renderer/../main/index.js';",
        "export * from './safe/../../preload/desktop-bridge.js';",
        "void import('electron');",
        "void import('node:fs');",
        "void import('fs');",
        "void import('fs/promises');",
        "void import('../main/index.js');",
        "void import('apps/desktop/src/main/index.js');",
        "void import('apps/desktop/src/preload/desktop-bridge.js');",
        "void import('./safe/../../preload/desktop-bridge.js');",
        'void import(`electron`);',
        'void import(`node:fs`);',
        'void import(`fs`);',
        "const privilegedTarget = 'electron';",
        'void import(privilegedTarget);',
        'void process;',
        'void Buffer;',
        'void require;',
        'void globalThis.process;',
      ].join('\n'),
      { filePath: rendererFile },
    );

    if (result === undefined) throw new Error('Expected one ESLint result');
    const ruleIds = result.messages.map(({ ruleId }) => ruleId);
    expect(ruleIds.filter((id) => id === 'no-restricted-imports')).toHaveLength(11);
    expect(ruleIds.filter((id) => id === 'no-restricted-globals')).toHaveLength(3);
    expect(ruleIds).toContain('no-restricted-properties');
    expect(ruleIds.filter((id) => id === 'no-restricted-syntax')).toHaveLength(12);
    expect(ruleIds).not.toContain(null);
  });

  it('allows browser-safe package and contract imports', async () => {
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: resolve(root, 'eslint.config.js'),
    });
    const [result] = await eslint.lintText(
      [
        "import { StrictMode } from 'react';",
        "import type { DesktopApi } from '../contracts/desktop-api.js';",
        "void import('./safe-chunk.js');",
        'void StrictMode;',
        'const api: DesktopApi | undefined = undefined;',
        'void api;',
      ].join('\n'),
      { filePath: rendererFile },
    );

    if (result === undefined) throw new Error('Expected one ESLint result');
    expect(result.messages).toEqual([]);
  });
});
