import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  lstatSync,
  linkSync,
  openSync,
  opendirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  createArtifactId,
  createArtifactVersionId,
  TimestampSchema,
} from '@writers-block/writing-project-domain';

import type { ProjectBackupId } from '../contracts.js';

import type {
  OwnedFileIdentity,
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
  makeDirectoryExclusive(path) {
    mkdirSync(path, { mode: 0o700 });
  },
  listDirectory(path) {
    return readdirSync(path);
  },
  listDirectoryBounded(path, maxEntries) {
    const before = lstatSync(path);
    if (!before.isDirectory()) throw new Error('directory-invalid');
    const directory = opendirSync(path);
    const entries: string[] = [];
    let overflow = false;
    try {
      for (;;) {
        const entry = directory.readSync();
        if (entry === null) break;
        if (entries.length === maxEntries) {
          overflow = true;
          break;
        }
        entries.push(entry.name);
      }
    } finally {
      directory.closeSync();
    }
    const after = lstatSync(path);
    if (!after.isDirectory() || before.dev !== after.dev || before.ino !== after.ino) {
      throw new Error('directory-changed');
    }
    return { entries, overflow };
  },
  ownedRegularFileSize(path) {
    const entry = lstatSync(path);
    if (!entry.isFile() || entry.nlink !== 1) return undefined;
    if (!Number.isSafeInteger(entry.size)) throw new Error('file-size-invalid');
    return entry.size;
  },
  readUtf8(path) {
    return readFileSync(path, 'utf8');
  },
  writeUtf8Exclusive(path, content) {
    writeFileSync(path, content, { encoding: 'utf8', flag: 'wx' });
  },
  rename: renameSync,
  promoteFileExclusive(source, target, expected: OwnedFileIdentity) {
    const before = lstatSync(source);
    if (
      !before.isFile() ||
      before.nlink !== 1 ||
      before.dev !== expected.device ||
      before.ino !== expected.inode ||
      before.size !== expected.byteSize
    ) {
      throw new Error('backup-source-changed');
    }
    linkSync(source, target);
    const linked = lstatSync(target);
    if (
      !linked.isFile() ||
      linked.dev !== expected.device ||
      linked.ino !== expected.inode ||
      linked.size !== expected.byteSize
    ) {
      unlinkSync(target);
      throw new Error('backup-promotion-invalid');
    }
    const sourceAfterLink = lstatSync(source);
    if (
      !sourceAfterLink.isFile() ||
      sourceAfterLink.nlink !== 2 ||
      sourceAfterLink.dev !== expected.device ||
      sourceAfterLink.ino !== expected.inode
    ) {
      throw new Error('backup-source-changed');
    }
    unlinkSync(source);
    const final = lstatSync(target);
    if (
      !final.isFile() ||
      final.nlink !== 1 ||
      final.dev !== expected.device ||
      final.ino !== expected.inode
    ) {
      throw new Error('backup-promotion-invalid');
    }
  },
  remove(path) {
    rmSync(path, { force: true });
  },
  removeOwnedFile(path, expected) {
    const tombstone = `${path}.retire-${randomBytes(16).toString('hex')}`;
    linkSync(path, tombstone);
    const original = lstatSync(path);
    const linked = lstatSync(tombstone);
    const matches = (entry: typeof original) =>
      entry.isFile() &&
      entry.nlink === 2 &&
      entry.dev === expected.device &&
      entry.ino === expected.inode &&
      entry.size === expected.byteSize;
    if (!matches(original) || !matches(linked)) {
      unlinkSync(tombstone);
      return false;
    }
    unlinkSync(path);
    const retained = lstatSync(tombstone);
    if (
      !retained.isFile() ||
      retained.nlink !== 1 ||
      retained.dev !== expected.device ||
      retained.ino !== expected.inode
    ) {
      return false;
    }
    unlinkSync(tombstone);
    return true;
  },
  removeDirectory(path) {
    rmdirSync(path);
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
  backup: {
    now: () => TimestampSchema.parse(new Date().toISOString()),
    createBackupId: () => randomBytes(16).toString('hex') as ProjectBackupId,
  },
  reconciliation: {
    now: () => TimestampSchema.parse(new Date().toISOString()),
    createArtifactId,
    createArtifactVersionId,
  },
};
