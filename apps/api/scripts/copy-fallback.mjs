import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = dirname(fileURLToPath(import.meta.url));
const sourceDir = join(currentDir, '..', 'src', 'catalog', 'fallback');
const destinationDir = join(currentDir, '..', 'dist', 'catalog', 'fallback');

await mkdir(destinationDir, { recursive: true });

const entries = await readdir(sourceDir, { withFileTypes: true });

await Promise.all(
  entries
    .filter((entry) => entry.isFile())
    .map((entry) => copyFile(join(sourceDir, entry.name), join(destinationDir, entry.name))),
);
