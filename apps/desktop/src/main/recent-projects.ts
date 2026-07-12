import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { z } from 'zod';

const MAX_PREFERENCE_BYTES = 8 * 1_024;
const ProjectDirectorySchema = z
  .string()
  .min(1)
  .max(4_096)
  .refine((value) => isAbsolute(value) && !value.includes('\0'));

const RecentProjectFileSchema = z
  .object({
    projectDirectory: ProjectDirectorySchema,
    version: z.literal(1),
  })
  .strict();

export interface RecentProjectRepository {
  clear(): void;
  load(): string | undefined;
  save(projectDirectory: string): void;
}

function assertRegularFile(path: string): void {
  const status = lstatSync(path);
  if (!status.isFile() || status.isSymbolicLink() || status.nlink !== 1) {
    throw new Error('Recent project preference is unavailable.');
  }
  if (status.size > MAX_PREFERENCE_BYTES) {
    throw new Error('Recent project preference is invalid.');
  }
}

function entryExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export function createNodeRecentProjectRepository(
  preferenceDirectory: string,
): RecentProjectRepository {
  if (!isAbsolute(preferenceDirectory)) {
    throw new Error('Recent project preference directory must be absolute.');
  }
  const path = join(preferenceDirectory, 'recent-project.json');
  const temporaryPath = join(preferenceDirectory, 'recent-project.json.tmp');

  return {
    clear() {
      for (const ownedPath of [temporaryPath, path]) {
        if (!entryExists(ownedPath)) continue;
        if (lstatSync(ownedPath).isSymbolicLink()) {
          rmSync(ownedPath);
          continue;
        }
        assertRegularFile(ownedPath);
        rmSync(ownedPath);
      }
    },
    load() {
      if (!entryExists(path)) return undefined;
      assertRegularFile(path);
      return RecentProjectFileSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).projectDirectory;
    },
    save(projectDirectory) {
      const value = RecentProjectFileSchema.parse({ projectDirectory, version: 1 });
      mkdirSync(preferenceDirectory, { mode: 0o700, recursive: true });
      if (entryExists(temporaryPath)) {
        assertRegularFile(temporaryPath);
        rmSync(temporaryPath);
      }
      writeFileSync(temporaryPath, `${JSON.stringify(value)}\n`, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
      renameSync(temporaryPath, path);
      chmodSync(path, 0o600);
    },
  };
}
