import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const currentFile = fileURLToPath(import.meta.url);
const scriptDir = dirname(currentFile);
const rootDir = resolve(scriptDir, '..');
const sourceDir = resolve(rootDir, 'data/presets');
const targetDir = resolve(rootDir, 'packages/prompt-core/dist/presets');

function ensureDirectory(path: string): void {
  mkdirSync(path, { recursive: true });
}

function copyJsonPresets(): void {
  rmSync(targetDir, { recursive: true, force: true });
  ensureDirectory(targetDir);

  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      const sourcePath = resolve(sourceDir, entry.name);
      const destinationPath = resolve(targetDir, entry.name);
      cpSync(sourcePath, destinationPath);
    }
  }
}

copyJsonPresets();
