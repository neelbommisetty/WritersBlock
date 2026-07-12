import { randomBytes } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  fsyncSync,
  mkdirSync,
  lstatSync,
  linkSync,
  openSync,
  opendirSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
  writeSync,
  type Stats,
} from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  createArtifactId,
  createArtifactVersionId,
  TimestampSchema,
} from '@writers-block/writing-project-domain';

import type { ProjectBackupId } from '../contracts.js';

import type {
  OwnedFileIdentity,
  OwnedFileObservation,
  OwnedUtf8File,
  ProjectDatabaseFactory,
  ProjectFileSystem,
  ProjectStoreDependencies,
} from './ports.js';
import { nodeProjectFileScanner } from './scanner.js';

function syncRegularPath(path: string): void {
  const descriptor = openSync(path, noFollowFlags(constants.O_RDONLY));
  try {
    const before = fstatSync(descriptor);
    const current = lstatSync(path);
    const identity = ownedIdentity(before);
    if (identity === undefined || !sameIdentity(current, identity)) {
      throw new Error('owned-file-source-changed');
    }
    fsyncSync(descriptor);
    const after = fstatSync(descriptor);
    const pathAfter = lstatSync(path);
    if (!stableStats(before, after) || !sameIdentity(pathAfter, identity)) {
      throw new Error('owned-file-source-changed');
    }
  } finally {
    closeSync(descriptor);
  }
}

function syncDirectoryPath(path: string): void {
  if (!Number.isInteger(constants.O_DIRECTORY) || constants.O_DIRECTORY === 0) {
    throw new Error('owned-directory-unsupported');
  }
  const descriptor = openSync(path, noFollowFlags(constants.O_RDONLY | constants.O_DIRECTORY));
  try {
    const before = fstatSync(descriptor);
    const current = lstatSync(path);
    if (
      !before.isDirectory() ||
      !current.isDirectory() ||
      before.dev !== current.dev ||
      before.ino !== current.ino
    ) {
      throw new Error('owned-directory-changed');
    }
    fsyncSync(descriptor);
    const after = fstatSync(descriptor);
    const pathAfter = lstatSync(path);
    if (
      !after.isDirectory() ||
      !pathAfter.isDirectory() ||
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.dev !== pathAfter.dev ||
      before.ino !== pathAfter.ino
    ) {
      throw new Error('owned-directory-changed');
    }
  } finally {
    closeSync(descriptor);
  }
}

function ownedIdentity(entry: Stats): OwnedFileIdentity | undefined {
  if (
    !entry.isFile() ||
    entry.nlink !== 1 ||
    !Number.isSafeInteger(entry.dev) ||
    !Number.isSafeInteger(entry.ino) ||
    !Number.isSafeInteger(entry.size) ||
    entry.size < 0
  ) {
    return undefined;
  }
  return {
    device: entry.dev,
    inode: entry.ino,
    byteSize: entry.size,
    modifiedTimeMs: entry.mtimeMs,
  };
}

function sameIdentity(
  entry: Stats,
  expected: OwnedFileIdentity,
  allowedLinkCounts: readonly number[] = [1],
): boolean {
  const actual =
    entry.isFile() && allowedLinkCounts.includes(entry.nlink)
      ? {
          device: entry.dev,
          inode: entry.ino,
          byteSize: entry.size,
          modifiedTimeMs: entry.mtimeMs,
        }
      : undefined;
  return (
    actual !== undefined &&
    actual.device === expected.device &&
    actual.inode === expected.inode &&
    actual.byteSize === expected.byteSize &&
    actual.modifiedTimeMs === expected.modifiedTimeMs
  );
}

function lstatIfPresent(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

function observeOwned(path: string): OwnedFileObservation {
  const entry = lstatIfPresent(path);
  if (entry === undefined) return { status: 'missing' };
  const identity = ownedIdentity(entry);
  return identity === undefined ? { status: 'unsafe' } : { status: 'owned', identity };
}

function rawMoveIdentity(entry: Stats): OwnedFileIdentity | undefined {
  if (
    !entry.isFile() ||
    (entry.nlink !== 1 && entry.nlink !== 2) ||
    !Number.isSafeInteger(entry.dev) ||
    !Number.isSafeInteger(entry.ino) ||
    !Number.isSafeInteger(entry.size) ||
    entry.size < 0
  ) {
    return undefined;
  }
  return {
    device: entry.dev,
    inode: entry.ino,
    byteSize: entry.size,
    modifiedTimeMs: entry.mtimeMs,
  };
}

function stableStats(before: Stats, after: Stats): boolean {
  return (
    before.dev === after.dev &&
    before.ino === after.ino &&
    before.size === after.size &&
    before.mtimeMs === after.mtimeMs &&
    before.ctimeMs === after.ctimeMs
  );
}

function noFollowFlags(flags: number): number {
  if (!Number.isInteger(constants.O_NOFOLLOW) || constants.O_NOFOLLOW === 0) {
    throw new Error('owned-file-unsupported');
  }
  return flags | constants.O_NOFOLLOW;
}

function validateByteLimit(maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new Error('owned-file-limit-invalid');
  }
}

function genericOwnedFileError(error: unknown): Error {
  return error instanceof Error && error.message.startsWith('owned-file-')
    ? error
    : new Error('owned-file-operation-failed');
}

function moveExclusive(
  source: string,
  target: string,
  expectedInput?: OwnedFileIdentity,
): OwnedFileIdentity {
  const sourceEntry = lstatIfPresent(source);
  const targetEntry = lstatIfPresent(target);
  const expected =
    expectedInput ??
    (sourceEntry === undefined ? undefined : rawMoveIdentity(sourceEntry)) ??
    (targetEntry === undefined ? undefined : rawMoveIdentity(targetEntry));
  if (expected === undefined) throw new Error('owned-file-source-changed');

  if (sourceEntry === undefined) {
    if (targetEntry === undefined || !sameIdentity(targetEntry, expected)) {
      throw new Error('owned-file-target-invalid');
    }
    syncDirectoryPath(dirname(source));
    syncDirectoryPath(dirname(target));
    return expected;
  }
  if (targetEntry === undefined) {
    if (!sameIdentity(sourceEntry, expected)) throw new Error('owned-file-source-changed');
    linkSync(source, target);
    syncDirectoryPath(dirname(target));
  } else if (
    !sameIdentity(sourceEntry, expected, [2]) ||
    !sameIdentity(targetEntry, expected, [2])
  ) {
    throw new Error('owned-file-target-invalid');
  } else {
    syncDirectoryPath(dirname(target));
  }

  const sourceLinked = lstatSync(source);
  const targetLinked = lstatSync(target);
  if (!sameIdentity(sourceLinked, expected, [2]) || !sameIdentity(targetLinked, expected, [2])) {
    throw new Error('owned-file-target-invalid');
  }
  unlinkSync(source);
  syncDirectoryPath(dirname(source));
  syncDirectoryPath(dirname(target));
  const final = lstatSync(target);
  if (!sameIdentity(final, expected)) throw new Error('owned-file-target-invalid');
  return expected;
}

function readOwnedDescriptor(descriptor: number, path: string, maxBytes: number): OwnedUtf8File {
  const before = fstatSync(descriptor);
  const identity = ownedIdentity(before);
  if (identity === undefined || identity.byteSize > maxBytes) {
    throw new Error('owned-file-invalid');
  }
  const bytes = Buffer.alloc(Math.min(identity.byteSize + 1, maxBytes + 1));
  let offset = 0;
  while (offset < bytes.length) {
    const count = readSync(descriptor, bytes, offset, bytes.length - offset, null);
    if (count === 0) break;
    offset += count;
  }
  if (offset !== identity.byteSize || offset > maxBytes) {
    throw new Error('owned-file-changed');
  }
  const after = fstatSync(descriptor);
  const pathAfter = lstatSync(path);
  if (!stableStats(before, after) || !sameIdentity(pathAfter, identity)) {
    throw new Error('owned-file-changed');
  }
  try {
    return {
      identity,
      content: new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset)),
    };
  } catch {
    throw new Error('owned-file-invalid-utf8');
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
  observeOwnedFile(path) {
    try {
      return observeOwned(path);
    } catch (error) {
      throw genericOwnedFileError(error);
    }
  },
  ownedFileIdentity(path) {
    try {
      return ownedIdentity(lstatSync(path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw genericOwnedFileError(error);
    }
  },
  ownedRegularFileSize(path) {
    const entry = lstatSync(path);
    if (!entry.isFile() || entry.nlink !== 1) return undefined;
    if (!Number.isSafeInteger(entry.size)) throw new Error('file-size-invalid');
    return entry.size;
  },
  readOwnedUtf8(path, maxBytes) {
    validateByteLimit(maxBytes);
    let descriptor: number | undefined;
    try {
      descriptor = openSync(path, noFollowFlags(constants.O_RDONLY));
      return readOwnedDescriptor(descriptor, path, maxBytes);
    } catch (error) {
      throw genericOwnedFileError(error);
    } finally {
      if (descriptor !== undefined) closeSync(descriptor);
    }
  },
  readUtf8(path) {
    return readFileSync(path, 'utf8');
  },
  copyOwnedFileExclusive(source, target, expected, maxBytes) {
    validateByteLimit(maxBytes);
    let sourceDescriptor: number | undefined;
    let targetDescriptor: number | undefined;
    try {
      sourceDescriptor = openSync(source, noFollowFlags(constants.O_RDONLY));
      const sourceBefore = fstatSync(sourceDescriptor);
      if (!sameIdentity(sourceBefore, expected) || expected.byteSize > maxBytes) {
        throw new Error('owned-file-source-changed');
      }
      targetDescriptor = openSync(
        target,
        noFollowFlags(constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL),
        0o600,
      );
      const buffer = Buffer.alloc(Math.min(64 * 1024, Math.max(1, maxBytes + 1)));
      let copied = 0;
      for (;;) {
        const count = readSync(sourceDescriptor, buffer, 0, buffer.length, null);
        if (count === 0) break;
        if (copied + count > maxBytes || copied + count > expected.byteSize) {
          throw new Error('owned-file-source-changed');
        }
        let written = 0;
        while (written < count) {
          written += writeSync(targetDescriptor, buffer, written, count - written);
        }
        copied += count;
      }
      if (copied !== expected.byteSize) throw new Error('owned-file-source-changed');
      fsyncSync(targetDescriptor);
      const sourceAfter = fstatSync(sourceDescriptor);
      const sourcePathAfter = lstatSync(source);
      if (!stableStats(sourceBefore, sourceAfter) || !sameIdentity(sourcePathAfter, expected)) {
        throw new Error('owned-file-source-changed');
      }
      const targetStats = fstatSync(targetDescriptor);
      const targetIdentity = ownedIdentity(targetStats);
      const targetPathStats = lstatSync(target);
      if (
        targetIdentity === undefined ||
        targetIdentity.byteSize !== expected.byteSize ||
        !sameIdentity(targetPathStats, targetIdentity)
      ) {
        throw new Error('owned-file-target-invalid');
      }
      return targetIdentity;
    } catch (error) {
      if (targetDescriptor !== undefined) {
        try {
          fsyncSync(targetDescriptor);
        } catch {
          // Preserve the target as evidence even when it cannot be synchronized.
        }
      }
      throw genericOwnedFileError(error);
    } finally {
      if (targetDescriptor !== undefined) closeSync(targetDescriptor);
      if (sourceDescriptor !== undefined) closeSync(sourceDescriptor);
    }
  },
  writeUtf8Exclusive(path, content) {
    writeFileSync(path, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  },
  rename: renameSync,
  moveOwnedFileExclusive(source, target, expected) {
    try {
      return moveExclusive(source, target, expected);
    } catch (error) {
      throw genericOwnedFileError(error);
    }
  },
  publishOwnedFileExclusive(source, target) {
    try {
      return moveExclusive(source, target);
    } catch (error) {
      throw genericOwnedFileError(error);
    }
  },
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
  syncFile: syncRegularPath,
  syncOwnedFile(path, expected) {
    let descriptor: number | undefined;
    try {
      descriptor = openSync(path, noFollowFlags(constants.O_RDONLY));
      const before = fstatSync(descriptor);
      if (!sameIdentity(before, expected)) throw new Error('owned-file-source-changed');
      fsyncSync(descriptor);
      const after = fstatSync(descriptor);
      const current = lstatSync(path);
      if (!sameIdentity(after, expected) || !sameIdentity(current, expected)) {
        throw new Error('owned-file-source-changed');
      }
    } catch (error) {
      throw genericOwnedFileError(error);
    } finally {
      if (descriptor !== undefined) closeSync(descriptor);
    }
  },
  syncDirectory: syncDirectoryPath,
  unlinkOwnedFile(path, expected) {
    try {
      const before = lstatSync(path);
      if (!sameIdentity(before, expected)) throw new Error('owned-file-source-changed');
      unlinkSync(path);
    } catch (error) {
      throw genericOwnedFileError(error);
    }
  },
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
