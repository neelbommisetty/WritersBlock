import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { hashContent } from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  findPortablePathCollisions,
  nodeProjectFileScanner,
  validateProjectObservedPath,
} from '../src/testing.js';

const directories: string[] = [];

function temporaryDirectory(prefix = 'writersblock-scan-'): string {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  directories.push(directory);
  return directory;
}

function safePath(value: string) {
  const result = validateProjectObservedPath(value);
  if (result === undefined) throw new Error(`Expected safe path: ${value}`);
  return result;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('bounded project file scanner', () => {
  it('returns deterministic Markdown observations without mutating files', () => {
    const directory = temporaryDirectory();
    mkdirSync(join(directory, 'chapters'), { recursive: true });
    mkdirSync(join(directory, '.writersblock'), { recursive: true });
    writeFileSync(join(directory, 'chapters/z.md'), 'Last');
    writeFileSync(join(directory, 'chapters/a.md'), 'First');
    writeFileSync(join(directory, 'notes.txt'), 'Plain text');
    writeFileSync(join(directory, 'utf8.md'), 'é');
    writeFileSync(join(directory, 'cover.png'), 'ignored');
    writeFileSync(join(directory, '.writersblock/hidden.md'), Buffer.from([0xff]));
    const before = {
      content: readFileSync(join(directory, 'chapters/a.md')),
      modifiedAt: statSync(join(directory, 'chapters/a.md')).mtimeMs,
    };

    const first = nodeProjectFileScanner.scan(directory);
    const second = nodeProjectFileScanner.scan(directory);

    expect(first).toEqual(second);
    expect(first.markdownFiles).toEqual([
      {
        relativePath: 'chapters/a.md',
        observedPath: 'chapters/a.md',
        content: 'First',
        contentHash: hashContent('First'),
        byteLength: 5,
      },
      {
        relativePath: 'chapters/z.md',
        observedPath: 'chapters/z.md',
        content: 'Last',
        contentHash: hashContent('Last'),
        byteLength: 4,
      },
      {
        relativePath: 'utf8.md',
        observedPath: 'utf8.md',
        content: 'é',
        contentHash: hashContent('é'),
        byteLength: 2,
      },
    ]);
    expect(first.issues).toEqual([
      { code: 'plain-text-requires-import', artifactIds: [], relativePaths: ['notes.txt'] },
    ]);
    expect(readFileSync(join(directory, 'chapters/a.md'))).toEqual(before.content);
    expect(statSync(join(directory, 'chapters/a.md')).mtimeMs).toBe(before.modifiedAt);
  });

  it('never follows symlink files or directories and rejects invalid UTF-8', () => {
    const directory = temporaryDirectory();
    const outside = temporaryDirectory('writersblock-outside-');
    writeFileSync(join(outside, 'secret.md'), 'outside');
    symlinkSync(join(outside, 'secret.md'), join(directory, 'linked.md'));
    symlinkSync(outside, join(directory, 'linked-directory'));
    writeFileSync(join(directory, 'invalid.md'), Buffer.from([0xc3, 0x28]));

    const result = nodeProjectFileScanner.scan(directory);

    expect(result.markdownFiles).toEqual([]);
    expect(result.issues).toEqual([
      { code: 'invalid-utf8', artifactIds: [], relativePaths: ['invalid.md'] },
      { code: 'unsafe-entry', artifactIds: [], relativePaths: ['linked-directory'] },
      { code: 'unsafe-entry', artifactIds: [], relativePaths: ['linked.md'] },
    ]);
    expect(readFileSync(join(outside, 'secret.md'), 'utf8')).toBe('outside');
  });

  it('charges invalid UTF-8 reads to the aggregate byte budget', () => {
    const directory = temporaryDirectory();
    writeFileSync(join(directory, 'a.md'), Buffer.from([0xff, 0xff, 0xff]));
    writeFileSync(join(directory, 'b.md'), Buffer.from([0xff, 0xff, 0xff]));

    expect(nodeProjectFileScanner.scan(directory, { maxTotalBytes: 3 })).toEqual({
      markdownFiles: [],
      issues: [
        { code: 'invalid-utf8', artifactIds: [], relativePaths: ['a.md'] },
        { code: 'scan-limit-exceeded', artifactIds: [], relativePaths: ['b.md'] },
      ],
    });
  });

  it('fails closed for relative, regular-file, and symlink project roots', () => {
    const directory = temporaryDirectory();
    const fileRoot = join(directory, 'file-root');
    const linkedRoot = join(directory, 'linked-root');
    writeFileSync(fileRoot, 'not a directory');
    symlinkSync(directory, linkedRoot);

    expect(nodeProjectFileScanner.scan('relative')).toEqual({
      markdownFiles: [],
      issues: [{ code: 'unsafe-entry', artifactIds: [], relativePaths: [] }],
    });
    expect(nodeProjectFileScanner.scan(fileRoot)).toEqual({
      markdownFiles: [],
      issues: [{ code: 'unsafe-entry', artifactIds: [], relativePaths: [] }],
    });
    expect(nodeProjectFileScanner.scan(linkedRoot)).toEqual({
      markdownFiles: [],
      issues: [{ code: 'unsafe-entry', artifactIds: [], relativePaths: [] }],
    });
  });

  it('validates portable observed paths and detects case-folded collisions deterministically', () => {
    expect(validateProjectObservedPath('../escape.md')).toBeUndefined();
    expect(validateProjectObservedPath('bad\\name.md')).toBeUndefined();
    expect(validateProjectObservedPath('Cafe\u0301.md')).toBeUndefined();
    expect(validateProjectObservedPath('.writersblock/hidden.md')).toBeUndefined();
    expect(findPortablePathCollisions([safePath('Z.md'), safePath('a.md')])).toEqual([]);
    expect(
      findPortablePathCollisions([
        safePath('Chapters/One.md'),
        safePath('notes.md'),
        safePath('chapters/one.md'),
      ]),
    ).toEqual([['Chapters/One.md', 'chapters/one.md']]);
  });

  it('enforces entry, depth, per-file, and total-byte limits', () => {
    const directory = temporaryDirectory();
    mkdirSync(join(directory, 'a/b'), { recursive: true });
    writeFileSync(join(directory, 'a/b/deep.md'), 'deep');
    writeFileSync(join(directory, 'one.md'), '12');
    writeFileSync(join(directory, 'two.md'), '34');

    expect(nodeProjectFileScanner.scan(directory, { maxEntries: 1 }).issues).toContainEqual(
      expect.objectContaining({ code: 'scan-limit-exceeded' }),
    );
    expect(nodeProjectFileScanner.scan(directory, { maxDepth: 1 }).issues).toContainEqual({
      code: 'scan-limit-exceeded',
      artifactIds: [],
      relativePaths: ['a/b'],
    });
    expect(nodeProjectFileScanner.scan(directory, { maxFileBytes: 3 }).issues).toContainEqual({
      code: 'scan-limit-exceeded',
      artifactIds: [],
      relativePaths: ['a/b/deep.md'],
    });
    expect(nodeProjectFileScanner.scan(directory, { maxTotalBytes: 3 }).issues).toContainEqual(
      expect.objectContaining({ code: 'scan-limit-exceeded' }),
    );
    expect(nodeProjectFileScanner.scan(directory, { maxEntries: 0 })).toEqual({
      markdownFiles: [],
      issues: [{ code: 'scan-limit-exceeded', artifactIds: [], relativePaths: [] }],
    });

    const nestedBudget = temporaryDirectory();
    mkdirSync(join(nestedBudget, 'a'));
    writeFileSync(join(nestedBudget, 'a/x.md'), 'x');
    writeFileSync(join(nestedBudget, 'z.md'), 'z');
    expect(nodeProjectFileScanner.scan(nestedBudget, { maxEntries: 2 })).toEqual({
      markdownFiles: [],
      issues: [{ code: 'scan-limit-exceeded', artifactIds: [], relativePaths: [] }],
    });
  });
});
