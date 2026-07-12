import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createNodeRecentProjectRepository } from '../../src/main/recent-projects.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-recent-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('recent project repository', () => {
  it('atomically persists one bounded main-only project path', () => {
    const preferenceDirectory = join(temporaryDirectory(), 'preferences');
    const projectDirectory = join(temporaryDirectory(), 'project');
    const repository = createNodeRecentProjectRepository(preferenceDirectory);

    expect(repository.load()).toBeUndefined();
    repository.save(projectDirectory);
    expect(repository.load()).toBe(projectDirectory);
    expect(lstatSync(join(preferenceDirectory, 'recent-project.json')).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(preferenceDirectory, 'recent-project.json'), 'utf8')).not.toContain(
      'manuscript',
    );

    repository.clear();
    expect(repository.load()).toBeUndefined();
  });

  it('rejects malformed, oversized, relative, and symlinked preference evidence', () => {
    const root = temporaryDirectory();
    const preferenceDirectory = join(root, 'preferences');
    mkdirSync(preferenceDirectory);
    const path = join(preferenceDirectory, 'recent-project.json');
    const repository = createNodeRecentProjectRepository(preferenceDirectory);

    writeFileSync(path, '{"version":2}\n');
    expect(() => repository.load()).toThrow();
    rmSync(path);
    writeFileSync(path, 'x'.repeat(8 * 1_024 + 1));
    expect(() => repository.load()).toThrow();
    rmSync(path);
    symlinkSync(join(root, 'outside'), path);
    expect(() => repository.load()).toThrow();
    repository.clear();
    expect(repository.load()).toBeUndefined();
    expect(() => createNodeRecentProjectRepository('relative')).toThrow();
  });
});
