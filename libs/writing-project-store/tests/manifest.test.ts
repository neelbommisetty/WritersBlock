import {
  createProjectId,
  ProjectRelativeMarkdownPathSchema,
  TimestampSchema,
  projectRelativeMarkdownPathKey,
  type Project,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  createProjectManifest,
  parseProjectManifest,
  parseProjectManifestJson,
  ProjectManifestError,
  PROJECT_STORE_RELATIVE_PATH,
} from '../src/manifest.js';

const timestamp = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
const project: Project = {
  schemaVersion: 1,
  kind: 'project',
  id: createProjectId(),
  name: 'Portable novel',
  description: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};

function expectManifestCode(input: unknown, code: ProjectManifestError['code']): void {
  try {
    parseProjectManifest(input);
  } catch (error) {
    expect(error).toBeInstanceOf(ProjectManifestError);
    expect((error as ProjectManifestError).code).toBe(code);
    return;
  }
  throw new Error('Expected manifest parsing to fail');
}

describe('portable project manifest', () => {
  it('round-trips the strict manifest and fixed project-local store descriptor', () => {
    const manifest = createProjectManifest(project);
    expect(parseProjectManifestJson(JSON.stringify(manifest))).toEqual(manifest);
    expect(manifest.store).toEqual({
      kind: 'sqlite',
      relativePath: PROJECT_STORE_RELATIVE_PATH,
      schemaVersion: 4,
    });
  });

  it('rejects unknown outer keys and invalid JSON without exposing input', () => {
    expectManifestCode({ ...createProjectManifest(project), extra: true }, 'manifest-invalid');
    expect(() => parseProjectManifestJson('{not-json')).toThrowError(
      expect.objectContaining({ code: 'manifest-invalid', message: 'manifest-invalid' }),
    );
  });

  it('distinguishes newer and otherwise unsupported manifest versions', () => {
    const manifest = createProjectManifest(project);
    expectManifestCode({ ...manifest, manifestVersion: 2 }, 'manifest-version-newer');
    expectManifestCode({ ...manifest, manifestVersion: 0 }, 'manifest-version-unsupported');
    expectManifestCode({ ...manifest, manifestVersion: '1' }, 'manifest-version-unsupported');
    expectManifestCode(
      { ...manifest, store: { ...manifest.store, schemaVersion: 5 } },
      'manifest-store-version-newer',
    );
    expect(
      parseProjectManifest({
        ...manifest,
        store: { ...manifest.store, schemaVersion: 1 },
      }).store.schemaVersion,
    ).toBe(1);
    expect(
      parseProjectManifest({
        ...manifest,
        store: { ...manifest.store, schemaVersion: 2 },
      }).store.schemaVersion,
    ).toBe(2);
    expect(
      parseProjectManifest({
        ...manifest,
        store: { ...manifest.store, schemaVersion: 3 },
      }).store.schemaVersion,
    ).toBe(3);
    expectManifestCode(
      { ...manifest, store: { ...manifest.store, schemaVersion: 0 } },
      'manifest-store-version-unsupported',
    );
    expectManifestCode(
      { ...manifest, project: { ...manifest.project, schemaVersion: 2 } },
      'manifest-project-version-newer',
    );
    expectManifestCode(
      { ...manifest, project: { ...manifest.project, schemaVersion: 0 } },
      'manifest-project-version-unsupported',
    );
  });
});

describe('portable artifact paths', () => {
  it.each([
    '/chapter.md',
    'C:/chapter.md',
    'drafts\\chapter.md',
    '../chapter.md',
    'drafts/./chapter.md',
    'drafts//chapter.md',
    '.writersblock/chapter.md',
    'chapter.txt',
    'chapter\0.md',
    'cafe\u0301.md',
  ])('rejects unsafe or nonportable path %s', (path) => {
    expect(ProjectRelativeMarkdownPathSchema.safeParse(path).success).toBe(false);
  });

  it('creates stable case-insensitive keys for collision detection', () => {
    const first = ProjectRelativeMarkdownPathSchema.parse('Drafts/Chapter.md');
    const second = ProjectRelativeMarkdownPathSchema.parse('drafts/chapter.md');
    expect(projectRelativeMarkdownPathKey(first)).toBe(projectRelativeMarkdownPathKey(second));
  });
});
