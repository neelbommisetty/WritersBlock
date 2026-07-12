import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  createArtifactId,
  createArtifactVersionId,
  TimestampSchema,
} from '@writers-block/writing-project-domain';

import type {
  ProjectDatabaseFactory,
  ProjectFileSystem,
  ProjectStoreDependencies,
} from './ports.js';
import { nodeProjectFileScanner } from './scanner.js';

function syncPath(path: string): void {
  const descriptor = openSync(path, 'r');
  try {
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
}

export const nodeProjectFileSystem: ProjectFileSystem = {
  entryKind(path) {
    try {
      const entry = lstatSync(path);
      if (entry.isFile()) return 'file';
      if (entry.isDirectory()) return 'directory';
      return 'other';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing';
      throw error;
    }
  },
  exists: existsSync,
  makeDirectory(path) {
    mkdirSync(path, { recursive: true });
  },
  listDirectory(path) {
    return readdirSync(path);
  },
  readUtf8(path) {
    return readFileSync(path, 'utf8');
  },
  writeUtf8Exclusive(path, content) {
    writeFileSync(path, content, { encoding: 'utf8', flag: 'wx' });
  },
  rename: renameSync,
  remove(path) {
    rmSync(path, { force: true });
  },
  syncFile: syncPath,
  syncDirectory: syncPath,
};

export const nodeProjectDatabaseFactory: ProjectDatabaseFactory = {
  open(path) {
    return new DatabaseSync(path, {
      allowExtension: false,
      enableDoubleQuotedStringLiterals: false,
      enableForeignKeyConstraints: true,
      timeout: 5_000,
    });
  },
  openReadOnly(path) {
    return new DatabaseSync(path, {
      allowExtension: false,
      enableDoubleQuotedStringLiterals: false,
      enableForeignKeyConstraints: true,
      readOnly: true,
      timeout: 5_000,
    });
  },
};

export const nodeProjectStoreDependencies: ProjectStoreDependencies = {
  fileSystem: nodeProjectFileSystem,
  projectFiles: nodeProjectFileScanner,
  databases: nodeProjectDatabaseFactory,
  reconciliation: {
    now: () => TimestampSchema.parse(new Date().toISOString()),
    createArtifactId,
    createArtifactVersionId,
  },
};
