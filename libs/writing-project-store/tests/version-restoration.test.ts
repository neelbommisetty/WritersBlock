import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
  createDecisionId,
  createProjectId,
  hashContent,
  validateWritingProjectGraph,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { createWritingProjectStore, openWritingProjectStore } from '../src/index.js';
import { createProjectStoreRuntime, nodeProjectStoreDependencies } from '../src/testing.js';

const CREATED_AT = TimestampSchema.parse('2026-07-12T16:00:00.000Z');
const EDITED_AT = TimestampSchema.parse('2026-07-12T16:01:00.000Z');
const RESTORED_AT = TimestampSchema.parse('2026-07-12T16:02:00.000Z');
const directories: string[] = [];

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-version-restore-'));
  directories.push(directory);
  const project = ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Restore project',
    description: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  });
  const artifactId = createArtifactId();
  const initialVersion = ArtifactVersionSchema.parse({
    schemaVersion: 1,
    kind: 'artifact-version',
    id: createArtifactVersionId(),
    projectId: project.id,
    artifactId,
    ordinal: 1,
    parentVersionId: null,
    content: 'Original chapter.',
    contentHash: hashContent('Original chapter.'),
    origin: { type: 'writer-edit' },
    createdAt: CREATED_AT,
  });
  const initialArtifact = ArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'artifact',
    id: artifactId,
    projectId: project.id,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    title: 'Chapter one',
    relativePath: 'chapters/one.md',
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: initialVersion.id,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  });
  const editedVersion = ArtifactVersionSchema.parse({
    ...initialVersion,
    id: createArtifactVersionId(),
    ordinal: 2,
    parentVersionId: initialVersion.id,
    content: 'Accepted revision.',
    contentHash: hashContent('Accepted revision.'),
    createdAt: EDITED_AT,
  });
  const editedArtifact = ArtifactSchema.parse({
    ...initialArtifact,
    currentVersionId: editedVersion.id,
    updatedAt: EDITED_AT,
  });
  return { directory, project, initialArtifact, initialVersion, editedArtifact, editedVersion };
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('artifact version restoration', () => {
  it('creates one traceable current version from an earlier ancestor and survives reopen', async () => {
    const context = setup();
    const store = createWritingProjectStore({
      projectDirectory: context.directory,
      project: context.project,
    });
    await store.createArtifact({
      artifact: context.initialArtifact,
      initialVersion: context.initialVersion,
    });
    await store.commitArtifactVersion({
      artifact: context.editedArtifact,
      version: context.editedVersion,
    });
    const decisionId = createDecisionId();
    const resultVersionId = createArtifactVersionId();

    await store.restoreArtifactVersion({
      artifactId: context.initialArtifact.id,
      sourceVersionId: context.initialVersion.id,
      expectedCurrentVersionId: context.editedVersion.id,
      decisionId,
      resultVersionId,
      restoredAt: RESTORED_AT,
    });

    const graph = store.readGraph();
    expect(graph.artifactVersions).toHaveLength(3);
    expect(graph.artifactVersions[2]).toMatchObject({
      id: resultVersionId,
      ordinal: 3,
      parentVersionId: context.editedVersion.id,
      content: context.initialVersion.content,
      contentHash: context.initialVersion.contentHash,
      origin: { type: 'restore', sourceVersionId: context.initialVersion.id, decisionId },
    });
    expect(graph.decisions).toEqual([
      expect.objectContaining({
        id: decisionId,
        decisionType: 'restore-version',
        status: 'committed',
        resultVersionId,
      }),
    ]);
    expect(graph.artifacts[0]?.currentVersionId).toBe(resultVersionId);
    expect(store.artifactSearch.search({ query: 'Original' })).toHaveLength(1);
    expect(readFileSync(join(context.directory, 'chapters/one.md'), 'utf8')).toBe(
      context.initialVersion.content,
    );
    expect(validateWritingProjectGraph(graph)).toEqual({ valid: true, issues: [] });
    store.close();

    const reopened = openWritingProjectStore({ projectDirectory: context.directory });
    expect(reopened.readGraph()).toMatchObject({
      artifacts: [{ currentVersionId: resultVersionId }],
      artifactVersions: [{}, {}, { id: resultVersionId }],
      decisions: [{ id: decisionId, resultVersionId }],
    });
    reopened.close();
  });

  it('fails closed for current, wrong-artifact, and stale-current sources', async () => {
    const context = setup();
    const store = createWritingProjectStore({
      projectDirectory: context.directory,
      project: context.project,
    });
    await store.createArtifact({
      artifact: context.initialArtifact,
      initialVersion: context.initialVersion,
    });
    await store.commitArtifactVersion({
      artifact: context.editedArtifact,
      version: context.editedVersion,
    });
    const commands = [
      {
        sourceVersionId: context.editedVersion.id,
        expectedCurrentVersionId: context.editedVersion.id,
      },
      {
        sourceVersionId: createArtifactVersionId(),
        expectedCurrentVersionId: context.editedVersion.id,
      },
      {
        sourceVersionId: context.initialVersion.id,
        expectedCurrentVersionId: context.initialVersion.id,
      },
    ];
    for (const command of commands) {
      await expect(
        store.restoreArtifactVersion({
          artifactId: context.initialArtifact.id,
          ...command,
          decisionId: createDecisionId(),
          resultVersionId: createArtifactVersionId(),
          restoredAt: RESTORED_AT,
        }),
      ).rejects.toMatchObject({ code: 'write-conflict' });
    }
    expect(store.readGraph().artifactVersions).toHaveLength(2);
    expect(store.readGraph().decisions).toEqual([]);
    expect(readFileSync(join(context.directory, 'chapters/one.md'), 'utf8')).toBe(
      context.editedVersion.content,
    );
    store.close();
  });

  it('recovers exactly one restore decision after Markdown promotion crashes', async () => {
    const context = setup();
    let crash = false;
    const runtime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      completedWritePhase(phase) {
        if (crash && phase === 'markdown-promoted') {
          crash = false;
          throw new Error('injected restore crash');
        }
      },
    });
    const store = runtime.create({
      projectDirectory: context.directory,
      project: context.project,
    });
    await store.createArtifact({
      artifact: context.initialArtifact,
      initialVersion: context.initialVersion,
    });
    await store.commitArtifactVersion({
      artifact: context.editedArtifact,
      version: context.editedVersion,
    });
    const decisionId = createDecisionId();
    const resultVersionId = createArtifactVersionId();
    crash = true;

    await expect(
      store.restoreArtifactVersion({
        artifactId: context.initialArtifact.id,
        sourceVersionId: context.initialVersion.id,
        expectedCurrentVersionId: context.editedVersion.id,
        decisionId,
        resultVersionId,
        restoredAt: RESTORED_AT,
      }),
    ).rejects.toMatchObject({ code: 'store-recovery-required' });
    store.close();

    const recovered = openWritingProjectStore({ projectDirectory: context.directory });
    const graph = recovered.readGraph();
    expect(graph.artifactVersions.filter((version) => version.id === resultVersionId)).toHaveLength(
      1,
    );
    expect(graph.decisions).toEqual([expect.objectContaining({ id: decisionId, resultVersionId })]);
    expect(graph.artifacts[0]?.currentVersionId).toBe(resultVersionId);
    expect(readFileSync(join(context.directory, 'chapters/one.md'), 'utf8')).toBe(
      context.initialVersion.content,
    );
    expect(validateWritingProjectGraph(graph)).toEqual({ valid: true, issues: [] });
    recovered.close();
  });
});
