import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { scanProjectImport } from '../src/index.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-project-import-'));
  directories.push(directory);
  return directory;
}

function snapshot(directory: string): unknown {
  return readdirSync(directory, { encoding: 'utf8', recursive: true })
    .map((relativePath) => String(relativePath))
    .map((relativePath) => {
      const path = join(directory, relativePath);
      const stats = lstatSync(path);
      return {
        relativePath,
        kind: stats.isSymbolicLink() ? 'link' : stats.isDirectory() ? 'directory' : 'file',
        bytes: stats.isFile() ? readFileSync(path).toString('hex') : undefined,
      };
    })
    .sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('project import scanner', () => {
  it('classifies supported files in normalized lexical order without mutating sources', () => {
    const directory = temporaryDirectory();
    mkdirSync(join(directory, 'Drafts'));
    writeFileSync(join(directory, 'z.txt'), 'Notes');
    writeFileSync(join(directory, 'Drafts', 'A.MD'), '# Opening');
    writeFileSync(join(directory, 'ignored.pdf'), 'ignored');
    const before = snapshot(directory);

    const result = scanProjectImport(directory);

    expect(result).toEqual({
      candidates: [
        expect.objectContaining({
          artifactType: 'manuscript',
          kind: 'markdown',
          label: 'A.MD',
          relativePath: 'Drafts/A.MD',
          content: '# Opening',
          byteLength: 9,
          typeConfidence: 'confident',
        }),
        expect.objectContaining({
          artifactType: 'other',
          kind: 'plain-text',
          label: 'z.txt',
          relativePath: 'z.txt',
          content: 'Notes',
          byteLength: 5,
          typeConfidence: 'confident',
        }),
      ],
      issues: [{ code: 'unsupported-file', labels: ['ignored.pdf'] }],
    });
    expect(snapshot(directory)).toEqual(before);
  });

  it('suggests writer-correctable artifact types from conservative signals', () => {
    const directory = temporaryDirectory();
    for (const [name, content] of [
      ['outline.md', '# Story structure'],
      ['characters.md', '# Cast notes'],
      ['world.md', '# Setting guide'],
      ['research.txt', 'Reference index'],
      ['chapter-01.md', '# Opening'],
      ['ideas.txt', 'Loose thoughts'],
      ['unknown.txt', 'Unclassified material'],
    ]) {
      writeFileSync(join(directory, name), content);
    }

    expect(
      scanProjectImport(directory).candidates.map(({ label, artifactType, typeConfidence }) => ({
        label,
        artifactType,
        typeConfidence,
      })),
    ).toEqual([
      { label: 'chapter-01.md', artifactType: 'manuscript', typeConfidence: 'confident' },
      {
        label: 'characters.md',
        artifactType: 'character-notes',
        typeConfidence: 'confident',
      },
      { label: 'ideas.txt', artifactType: 'other', typeConfidence: 'confident' },
      { label: 'outline.md', artifactType: 'outline', typeConfidence: 'confident' },
      { label: 'research.txt', artifactType: 'research', typeConfidence: 'confident' },
      { label: 'unknown.txt', artifactType: 'other', typeConfidence: 'uncertain' },
      { label: 'world.md', artifactType: 'world-notes', typeConfidence: 'confident' },
    ]);
  });

  it('excludes duplicate, empty, malformed, symlinked, and oversized sources safely', () => {
    const directory = temporaryDirectory();
    const external = join(temporaryDirectory(), 'outside.md');
    writeFileSync(external, 'outside prose');
    writeFileSync(join(directory, 'first.md'), 'Duplicate');
    writeFileSync(join(directory, 'second.txt'), 'Duplicate');
    writeFileSync(join(directory, 'empty.md'), '  \n');
    writeFileSync(join(directory, 'invalid.txt'), Buffer.from([0xc3, 0x28]));
    writeFileSync(join(directory, 'large.md'), '12345');
    symlinkSync(external, join(directory, 'linked.md'));

    const result = scanProjectImport(directory, { maxFileBytes: 4 });

    expect(result.candidates).toEqual([]);
    expect(result.issues).toEqual([
      { code: 'empty-file', labels: ['empty.md'] },
      { code: 'malformed-file', labels: ['invalid.txt'] },
      { code: 'oversize-file', labels: ['first.md'] },
      { code: 'oversize-file', labels: ['large.md'] },
      { code: 'oversize-file', labels: ['second.txt'] },
      { code: 'symlink-entry', labels: ['linked.md'] },
    ]);
    expect(JSON.stringify(result.issues)).not.toContain(directory);
    expect(JSON.stringify(result.issues)).not.toContain('outside prose');
    expect(JSON.stringify(result.issues)).not.toContain('Error');
  });

  it('preserves duplicate candidates with deterministic main-only review evidence', () => {
    const directory = temporaryDirectory();
    writeFileSync(join(directory, 'b.txt'), 'Same');
    writeFileSync(join(directory, 'a.md'), 'Same');

    const result = scanProjectImport(directory);
    expect(result.candidates.map(({ relativePath }) => relativePath)).toEqual(['a.md', 'b.txt']);
    expect(result.issues).toEqual([
      {
        code: 'duplicate-content',
        labels: ['a.md', 'b.txt'],
        relativePaths: ['a.md', 'b.txt'],
      },
    ]);
  });

  it('reports an empty source without inventing candidates', () => {
    expect(scanProjectImport(temporaryDirectory())).toEqual({
      candidates: [],
      issues: [{ code: 'empty-source', labels: [] }],
    });
  });

  it('bounds depth, entries, files, and total bytes deterministically', () => {
    const depth = temporaryDirectory();
    mkdirSync(join(depth, 'one', 'two'), { recursive: true });
    writeFileSync(join(depth, 'one', 'two', 'deep.md'), 'deep');
    expect(scanProjectImport(depth, { maxDepth: 1 }).issues).toEqual([
      { code: 'scan-limit-exceeded', labels: ['two'] },
    ]);

    const entries = temporaryDirectory();
    writeFileSync(join(entries, 'a.md'), 'a');
    writeFileSync(join(entries, 'b.md'), 'b');
    expect(scanProjectImport(entries, { maxEntries: 1 })).toEqual({
      candidates: [],
      issues: [{ code: 'scan-limit-exceeded', labels: [expect.any(String)] }],
    });

    const files = temporaryDirectory();
    writeFileSync(join(files, 'a.md'), 'a');
    writeFileSync(join(files, 'b.md'), 'b');
    expect(scanProjectImport(files, { maxFiles: 1 }).issues).toEqual([
      { code: 'scan-limit-exceeded', labels: ['b.md'] },
    ]);

    const bytes = temporaryDirectory();
    writeFileSync(join(bytes, 'a.md'), '123');
    writeFileSync(join(bytes, 'b.md'), '456');
    expect(scanProjectImport(bytes, { maxTotalBytes: 5 }).issues).toEqual([
      { code: 'scan-limit-exceeded', labels: ['b.md'] },
    ]);

    const nested = temporaryDirectory();
    mkdirSync(join(nested, 'a', 'nested'), { recursive: true });
    writeFileSync(join(nested, 'a', 'nested', 'one.md'), 'one');
    writeFileSync(join(nested, 'a', 'nested', 'two.md'), 'two');
    writeFileSync(join(nested, 'z.md'), 'z');
    expect(scanProjectImport(nested, { maxEntries: 3 })).toEqual({
      candidates: [],
      issues: [{ code: 'scan-limit-exceeded', labels: ['nested'] }],
    });

    expect(() => scanProjectImport(nested, { maxEntries: 0 })).toThrow(
      'project-import-limit-invalid',
    );
    expect(() =>
      scanProjectImport(nested, {
        maxEntries: 10_001,
      }),
    ).toThrow('project-import-limit-invalid');
  });

  it('maps inaccessible entries to fixed codes without leaking raw errors', () => {
    const directory = temporaryDirectory();
    const inaccessible = join(directory, 'private.md');
    writeFileSync(inaccessible, 'private');
    chmodSync(inaccessible, 0o000);
    try {
      const result = scanProjectImport(directory);
      expect(result.issues).toEqual([{ code: 'inaccessible-entry', labels: ['private.md'] }]);
      expect(JSON.stringify(result)).not.toContain(directory);
      expect(JSON.stringify(result)).not.toContain('EACCES');
    } finally {
      chmodSync(inaccessible, 0o600);
    }
  });
});
