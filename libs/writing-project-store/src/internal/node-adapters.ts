import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import type {
  ProjectDatabaseFactory,
  ProjectFileSystem,
  ProjectStoreDependencies,
} from './ports.js';

function syncPath(path: string): void {
  const descriptor = openSync(path, 'r');
  try {
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
}

export const nodeProjectFileSystem: ProjectFileSystem = {
  exists: existsSync,
  makeDirectory(path) {
    mkdirSync(path, { recursive: true });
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
};

export const nodeProjectStoreDependencies: ProjectStoreDependencies = {
  fileSystem: nodeProjectFileSystem,
  databases: nodeProjectDatabaseFactory,
};
