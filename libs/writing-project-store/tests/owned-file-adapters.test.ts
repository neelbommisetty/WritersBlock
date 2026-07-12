import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { nodeProjectStoreDependencies } from '../src/testing.js';

const directories: string[] = [];
const fileSystem = nodeProjectStoreDependencies.fileSystem;

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-owned-files-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('owned file Node adapters', () => {
  it('identifies only single-link regular files and treats absence as undefined', () => {
    const directory = temporaryDirectory();
    const source = join(directory, 'source.md');
    const linked = join(directory, 'linked.md');
    const symbolic = join(directory, 'symbolic.md');
    writeFileSync(source, 'draft', 'utf8');

    expect(fileSystem.ownedFileIdentity(source)).toEqual({
      device: lstatSync(source).dev,
      inode: lstatSync(source).ino,
      byteSize: 5,
      modifiedTimeMs: lstatSync(source).mtimeMs,
    });
    expect(fileSystem.ownedFileIdentity(join(directory, 'missing.md'))).toBeUndefined();

    symlinkSync(source, symbolic);
    expect(fileSystem.ownedFileIdentity(symbolic)).toBeUndefined();
    linkSync(source, linked);
    expect(fileSystem.ownedFileIdentity(source)).toBeUndefined();
    expect(fileSystem.ownedFileIdentity(linked)).toBeUndefined();
  });

  it('reads bounded strict UTF-8 without following links', () => {
    const directory = temporaryDirectory();
    const source = join(directory, 'source.md');
    const symbolic = join(directory, 'symbolic.md');
    const invalid = join(directory, 'invalid.md');
    writeFileSync(source, 'Café', 'utf8');
    symlinkSync(source, symbolic);
    writeFileSync(invalid, Buffer.from([0xc3, 0x28]));

    const read = fileSystem.readOwnedUtf8(source, 5);
    expect(read.content).toBe('Café');
    expect(read.identity).toEqual(fileSystem.ownedFileIdentity(source));
    expect(() => fileSystem.readOwnedUtf8(source, 4)).toThrow('owned-file-invalid');
    expect(() => fileSystem.readOwnedUtf8(symbolic, 100)).toThrow('owned-file-operation-failed');
    expect(() => fileSystem.readOwnedUtf8(invalid, 100)).toThrow('owned-file-invalid-utf8');
  });

  it('copies exclusively with mode 0600 and leaves existing target evidence untouched', () => {
    const directory = temporaryDirectory();
    const source = join(directory, 'source.sqlite3');
    const target = join(directory, 'snapshot.sqlite3');
    writeFileSync(source, 'snapshot', 'utf8');
    chmodSync(source, 0o644);
    const expected = fileSystem.ownedFileIdentity(source);
    if (expected === undefined) throw new Error('Expected owned source');

    const copied = fileSystem.copyOwnedFileExclusive(source, target, expected, 100);
    expect(readFileSync(target, 'utf8')).toBe('snapshot');
    expect(copied).toEqual(fileSystem.ownedFileIdentity(target));
    expect(lstatSync(target).mode & 0o777).toBe(0o600);

    const retained = join(directory, 'retained.sqlite3');
    writeFileSync(retained, 'retain-me', 'utf8');
    expect(() => fileSystem.copyOwnedFileExclusive(source, retained, expected, 100)).toThrow(
      'owned-file-operation-failed',
    );
    expect(readFileSync(retained, 'utf8')).toBe('retain-me');

    const absent = join(directory, 'not-created.sqlite3');
    expect(() =>
      fileSystem.copyOwnedFileExclusive(
        source,
        absent,
        { ...expected, byteSize: expected.byteSize + 1 },
        100,
      ),
    ).toThrow('owned-file-source-changed');
    expect(existsSync(absent)).toBe(false);
  });

  it('renames only the expected owned file onto an absent same-device target', () => {
    const directory = temporaryDirectory();
    const source = join(directory, 'source.sqlite3');
    const target = join(directory, 'restored.sqlite3');
    writeFileSync(source, 'restore', 'utf8');
    const expected = fileSystem.ownedFileIdentity(source);
    if (expected === undefined) throw new Error('Expected owned source');

    expect(fileSystem.moveOwnedFileExclusive(source, target, expected)).toEqual(expected);
    expect(existsSync(source)).toBe(false);
    expect(fileSystem.ownedFileIdentity(target)).toEqual(expected);

    const replacement = join(directory, 'replacement.sqlite3');
    writeFileSync(replacement, 'replacement', 'utf8');
    const occupied = join(directory, 'occupied.sqlite3');
    writeFileSync(occupied, 'keep', 'utf8');
    const replacementIdentity = fileSystem.ownedFileIdentity(replacement);
    if (replacementIdentity === undefined) throw new Error('Expected owned replacement');
    expect(() =>
      fileSystem.moveOwnedFileExclusive(replacement, occupied, replacementIdentity),
    ).toThrow('owned-file-target-invalid');
    expect(readFileSync(occupied, 'utf8')).toBe('keep');
    expect(readFileSync(replacement, 'utf8')).toBe('replacement');

    const interruptedSource = join(directory, 'interrupted-source.sqlite3');
    const interruptedTarget = join(directory, 'interrupted-target.sqlite3');
    writeFileSync(interruptedSource, 'interrupted', 'utf8');
    const interruptedIdentity = fileSystem.ownedFileIdentity(interruptedSource);
    if (interruptedIdentity === undefined) throw new Error('Expected interrupted source');
    linkSync(interruptedSource, interruptedTarget);
    expect(
      fileSystem.moveOwnedFileExclusive(interruptedSource, interruptedTarget, interruptedIdentity),
    ).toEqual(interruptedIdentity);
    expect(existsSync(interruptedSource)).toBe(false);
    expect(readFileSync(interruptedTarget, 'utf8')).toBe('interrupted');
  });
});
