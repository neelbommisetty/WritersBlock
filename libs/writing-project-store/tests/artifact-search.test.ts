import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  ProjectSchema,
  TimestampSchema,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  hashContent,
  type Artifact,
  type ArtifactType,
  type ArtifactVersion,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { ProjectStoreError, createWritingProjectStore } from '../src/index.js';

const directories: string[] = [];
const createdAt = TimestampSchema.parse('2026-07-12T18:00:00.000Z');

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

function records(
  projectId: ReturnType<typeof createProjectId>,
  title: string,
  content: string,
  options: {
    artifactType?: ArtifactType;
    lifecycleStatus?: Artifact['lifecycleStatus'];
  } = {},
): { artifact: Artifact; version: ArtifactVersion } {
  const artifactId = createArtifactId();
  const versionId = createArtifactVersionId();
  const version = ArtifactVersionSchema.parse({
    artifactId,
    content,
    contentHash: hashContent(content),
    createdAt,
    id: versionId,
    kind: 'artifact-version',
    ordinal: 1,
    origin: { type: 'writer-edit' },
    parentVersionId: null,
    projectId,
    schemaVersion: 1,
  });
  return {
    artifact: ArtifactSchema.parse({
      artifactType: options.artifactType ?? BUILTIN_ARTIFACT_TYPES.manuscript,
      canonicalStatus: 'canonical',
      createdAt,
      currentVersionId: versionId,
      id: artifactId,
      kind: 'artifact',
      lifecycleStatus: options.lifecycleStatus ?? 'active',
      projectId,
      relativePath: `${artifactId}.md`,
      schemaVersion: 1,
      title,
      updatedAt: createdAt,
    }),
    version,
  };
}

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-search-'));
  directories.push(directory);
  const project = ProjectSchema.parse({
    createdAt,
    description: null,
    id: createProjectId(),
    kind: 'project',
    name: 'Search project',
    schemaVersion: 1,
    updatedAt: createdAt,
  });
  return { project, store: createWritingProjectStore({ projectDirectory: directory, project }) };
}

describe('artifact search repository', () => {
  it('treats hostile MATCH syntax as literal terms and supports Unicode', async () => {
    const { project, store } = setup();
    const cafe = records(project.id, 'Café', 'A café beside the harbor.');
    await store.createArtifact({ artifact: cafe.artifact, initialVersion: cafe.version });

    expect(store.artifactSearch.search({ query: 'café' })).toEqual([
      { artifactId: cafe.artifact.id, versionId: cafe.version.id },
    ]);
    expect(store.artifactSearch.search({ query: 'café OR missing:* NEAR(secret)' })).toEqual([]);
    expect(store.artifactSearch.search({ query: '***' })).toEqual([]);
    expect(() => store.artifactSearch.search({ query: 'x'.repeat(257) })).toThrow(
      new ProjectStoreError('search-query-invalid'),
    );
    store.close();
  });

  it('filters active current artifacts by type and enforces deterministic limits', async () => {
    const { project, store } = setup();
    const customType = { key: 'scene-notes', label: 'Scene notes' } as const;
    const first = records(project.id, 'First', 'shared token', { artifactType: customType });
    const second = records(project.id, 'Second', 'shared token', { artifactType: customType });
    const third = records(project.id, 'Third', 'shared token');
    const archived = records(project.id, 'Archived', 'shared token', {
      artifactType: customType,
      lifecycleStatus: 'archived',
    });
    for (const entry of [first, second, third, archived]) {
      await store.createArtifact({ artifact: entry.artifact, initialVersion: entry.version });
    }

    const expectedCustom = [first, second]
      .sort((left, right) => (left.artifact.id < right.artifact.id ? -1 : 1))
      .map(({ artifact, version }) => ({ artifactId: artifact.id, versionId: version.id }));
    expect(
      store.artifactSearch.search({ artifactTypeKey: customType.key, limit: 20, query: 'shared' }),
    ).toEqual(expectedCustom);
    expect(store.artifactSearch.search({ limit: 2, query: 'shared' })).toHaveLength(2);
    expect(() => store.artifactSearch.search({ limit: 21, query: 'shared' })).toThrow(
      new ProjectStoreError('search-query-invalid'),
    );
    store.close();
  });

  it('returns the newly current version after a coordinated write', async () => {
    const { project, store } = setup();
    const initial = records(project.id, 'Chapter', 'old phrase');
    await store.createArtifact({ artifact: initial.artifact, initialVersion: initial.version });
    const nextId = createArtifactVersionId();
    const nextVersion = ArtifactVersionSchema.parse({
      ...initial.version,
      content: 'new phrase',
      contentHash: hashContent('new phrase'),
      createdAt: TimestampSchema.parse('2026-07-12T18:01:00.000Z'),
      id: nextId,
      ordinal: 2,
      parentVersionId: initial.version.id,
    });
    const nextArtifact = ArtifactSchema.parse({
      ...initial.artifact,
      currentVersionId: nextId,
      updatedAt: nextVersion.createdAt,
    });
    await store.commitArtifactVersion({ artifact: nextArtifact, version: nextVersion });

    expect(store.artifactSearch.search({ query: 'old' })).toEqual([]);
    expect(store.artifactSearch.search({ query: 'new' })).toEqual([
      { artifactId: initial.artifact.id, versionId: nextId },
    ]);
    store.close();
  });
});
