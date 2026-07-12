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
} from '@writers-block/writing-project-domain';
import type { WritingProjectStore } from '@writers-block/writing-project-store';
import { describe, expect, it, vi } from 'vitest';

import {
  createProjectReadTools,
  ProjectReadToolError,
} from '../../../src/main/agent-tools/project-read-tools.js';
import { createProjectSession } from '../../../src/main/project-session.js';

const createdAt = TimestampSchema.parse('2026-07-12T20:00:00.000Z');

function fixture(content = 'A café 😊 opens beside the harbor.') {
  const project = ProjectSchema.parse({
    createdAt,
    description: null,
    id: createProjectId(),
    kind: 'project',
    name: 'Grounded tools',
    schemaVersion: 1,
    updatedAt: createdAt,
  });
  const artifactId = createArtifactId();
  const versionId = createArtifactVersionId();
  const priorVersionId = createArtifactVersionId();
  const artifact = ArtifactSchema.parse({
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    canonicalStatus: 'canonical',
    createdAt,
    currentVersionId: versionId,
    id: artifactId,
    kind: 'artifact',
    lifecycleStatus: 'active',
    projectId: project.id,
    relativePath: 'chapter.md',
    schemaVersion: 1,
    title: 'Harbor opening',
    updatedAt: createdAt,
  });
  const version = ArtifactVersionSchema.parse({
    artifactId,
    content,
    contentHash: hashContent(content),
    createdAt,
    id: versionId,
    kind: 'artifact-version',
    ordinal: 2,
    origin: { type: 'writer-edit' },
    parentVersionId: priorVersionId,
    projectId: project.id,
    schemaVersion: 1,
  });
  const prior = ArtifactVersionSchema.parse({
    ...version,
    content: 'Earlier harbor opening.',
    contentHash: hashContent('Earlier harbor opening.'),
    id: priorVersionId,
    ordinal: 1,
    parentVersionId: null,
  });
  const artifactSearch = { search: vi.fn(() => [{ artifactId, versionId }]) };
  const store = {
    artifactFiles: {
      get: () => ({ artifactId, changedAt: createdAt, status: 'present' }),
      list: () => [{ artifactId, changedAt: createdAt, status: 'present' }],
    },
    artifactSearch,
    artifacts: {
      get: (id: string) => (id === artifactId ? artifact : undefined),
      getVersion: (id: string) =>
        id === versionId ? version : id === priorVersionId ? prior : undefined,
      list: () => [artifact],
      listVersions: () => [prior, version],
    },
    close: vi.fn(),
    projects: { get: () => project },
    reconciliation: { changes: [], issues: [], status: 'clean' },
    startup: { status: 'normal' },
  } as unknown as WritingProjectStore;
  return { artifact, artifactSearch, prior, project, store, version };
}

describe('main-only project read tools', () => {
  it('lists bounded active identity and reads retained UTF-16 ranges', () => {
    const value = fixture();
    const tools = createProjectReadTools({
      getActiveStore: () => value.store,
      projectId: value.project.id,
    });

    expect(tools.listArtifacts({})).toEqual({
      artifacts: [
        {
          artifactId: value.artifact.id,
          artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
          availability: 'present',
          title: 'Harbor opening',
          versionId: value.version.id,
        },
      ],
      truncated: false,
    });
    expect(
      tools.readArtifact({
        artifactId: value.artifact.id,
        range: { end: 9, start: 7, unit: 'utf16-code-unit' },
        versionId: value.version.id,
      }),
    ).toMatchObject({ range: { end: 9, start: 7 }, text: '😊' });
    expect(
      tools.readArtifact({ artifactId: value.artifact.id, versionId: value.prior.id }),
    ).toMatchObject({ text: 'Earlier harbor opening.', versionId: value.prior.id });
    expect(() =>
      tools.readArtifact(
        { artifactId: value.artifact.id, versionId: value.prior.id },
        { requireCurrent: true },
      ),
    ).toThrow(new ProjectReadToolError('STALE_PROJECT'));
    expect(
      tools.readArtifact(
        { artifactId: value.artifact.id, versionId: value.version.id },
        { requireCurrent: true },
      ),
    ).toMatchObject({ versionId: value.version.id });
  });

  it('returns exact bounded search evidence for case and diacritic-insensitive FTS hits', () => {
    const value = fixture();
    const tools = createProjectReadTools({
      getActiveStore: () => value.store,
      projectId: value.project.id,
    });

    const output = tools.searchProject({ query: 'CAFE' });
    expect(value.artifactSearch.search).toHaveBeenCalledWith({ limit: 8, query: 'CAFE' });
    expect(output.results).toEqual([
      expect.objectContaining({
        artifactId: value.artifact.id,
        matchRange: { end: 6, start: 2, unit: 'utf16-code-unit' },
        snippet: value.version.content,
        versionId: value.version.id,
      }),
    ]);
    expect(JSON.stringify(output)).not.toMatch(/relativePath|contentHash|sourcePath/iu);
  });

  it('binds to one project and rejects invalid ranges, queries, and cancellation safely', () => {
    const value = fixture();
    let active: WritingProjectStore | undefined = value.store;
    const tools = createProjectReadTools({
      getActiveStore: () => active,
      projectId: value.project.id,
    });
    expect(() =>
      tools.readArtifact({
        artifactId: value.artifact.id,
        range: { end: 999, start: 0, unit: 'utf16-code-unit' },
        versionId: value.version.id,
      }),
    ).toThrow(new ProjectReadToolError('INVALID_RANGE'));
    expect(() => tools.searchProject({ query: '***' })).toThrow(
      new ProjectReadToolError('INVALID_QUERY'),
    );
    const controller = new AbortController();
    controller.abort();
    expect(() => tools.listArtifacts({}, { signal: controller.signal })).toThrow(
      new ProjectReadToolError('CANCELLED'),
    );

    const replacement = fixture('Replacement project').store;
    active = replacement;
    expect(() => tools.listArtifacts({})).toThrow(new ProjectReadToolError('STALE_PROJECT'));
    active = undefined;
    expect(() => tools.listArtifacts({})).toThrow(new ProjectReadToolError('NO_ACTIVE_PROJECT'));
  });

  it('exposes a project-bound capability from the owning session without IPC', () => {
    const value = fixture();
    const session = createProjectSession();
    session.activate(value.store);
    expect(
      session.createProjectReadTools(value.project.id).listArtifacts({}).artifacts,
    ).toHaveLength(1);
  });
});
