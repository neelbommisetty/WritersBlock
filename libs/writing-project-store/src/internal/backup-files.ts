import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';

import { ProjectStoreError } from '../errors.js';

export interface BackupFileDigest {
  readonly byteSize: number;
  readonly checksum: `sha256:${string}`;
  readonly device: number;
  readonly inode: number;
  readonly modifiedTimeMs: number;
}

export function digestOwnedRegularFile(
  path: string,
  maxBytes = Number.MAX_SAFE_INTEGER,
): BackupFileDigest {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new ProjectStoreError('store-io-failed');
  }
  if (!Number.isInteger(constants.O_NOFOLLOW) || constants.O_NOFOLLOW === 0) {
    throw new ProjectStoreError('store-io-failed');
  }
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = fstatSync(descriptor);
    const current = lstatSync(path);
    if (
      !opened.isFile() ||
      !current.isFile() ||
      opened.dev !== current.dev ||
      opened.ino !== current.ino ||
      opened.nlink !== 1 ||
      !Number.isSafeInteger(opened.size) ||
      opened.size < 0 ||
      opened.size > maxBytes
    ) {
      throw new ProjectStoreError('store-io-failed');
    }
    const hash = createHash('sha256');
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let byteSize = 0;
    for (;;) {
      const count = readSync(descriptor, buffer, 0, buffer.length, null);
      if (count === 0) break;
      hash.update(buffer.subarray(0, count));
      byteSize += count;
      if (!Number.isSafeInteger(byteSize) || byteSize > maxBytes) {
        throw new ProjectStoreError('store-io-failed');
      }
    }
    const afterRead = fstatSync(descriptor);
    const after = lstatSync(path);
    if (
      !after.isFile() ||
      after.nlink !== 1 ||
      afterRead.nlink !== 1 ||
      opened.dev !== after.dev ||
      opened.ino !== after.ino ||
      opened.dev !== afterRead.dev ||
      opened.ino !== afterRead.ino ||
      opened.mtimeMs !== afterRead.mtimeMs ||
      opened.ctimeMs !== afterRead.ctimeMs ||
      byteSize !== opened.size ||
      afterRead.size !== opened.size
    ) {
      throw new ProjectStoreError('store-io-failed');
    }
    return {
      byteSize,
      checksum: `sha256:${hash.digest('hex')}`,
      device: opened.dev,
      inode: opened.ino,
      modifiedTimeMs: afterRead.mtimeMs,
    };
  } catch (error) {
    if (error instanceof ProjectStoreError) throw error;
    throw new ProjectStoreError('store-io-failed');
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // The read result is already complete; close failure cannot make the digest unsafe.
      }
    }
  }
}
