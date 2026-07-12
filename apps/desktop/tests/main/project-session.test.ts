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
  createDecisionId,
  createProjectId,
  createRevisionProposalId,
  hashContent,
} from '@writers-block/writing-project-domain';
import {
  ProjectStoreError,
  createWritingProjectStore,
  openWritingProjectStore,
  type WritingProjectStore,
} from '@writers-block/writing-project-store';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createProjectSession } from '../../src/main/project-session.js';

const updatedAt = TimestampSchema.parse('2026-07-12T05:00:00.000Z');
const temporaryDirectories: string[] = [];

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop()!, { force: true, recursive: true });
  }
});

function store(name: string, close = vi.fn(), missingArtifactCount = 0): WritingProjectStore {
  const project = ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name,
    description: null,
    createdAt: updatedAt,
    updatedAt,
  });
  return {
    artifactFiles: {
      list: () =>
        Array.from({ length: missingArtifactCount }, () => ({ status: 'missing' })) as never,
    },
    artifacts: { list: () => [] },
    close,
    projects: { get: () => project },
    reconciliation: { status: 'clean', changes: [], issues: [] },
    startup: { status: 'normal' },
  } as unknown as WritingProjectStore;
}

describe('project session', () => {
  it('summarizes the active store without exposing its project path', () => {
    const session = createProjectSession();
    const active = store('Northbound', vi.fn(), 2);

    expect(session.activate(active)).toEqual({
      artifactCount: 0,
      description: null,
      id: active.projects.get().id,
      missingArtifactCount: 2,
      name: 'Northbound',
      reconciliationStatus: 'clean',
      startupStatus: 'normal',
      updatedAt,
    });
    expect(JSON.stringify(session.current())).not.toContain('/');
  });

  it('projects bounded version metadata without historical content or private provenance', () => {
    const active = store('Northbound');
    const projectId = active.projects.get().id;
    const artifactId = createArtifactId();
    const importedVersionId = createArtifactVersionId();
    const acceptedVersionId = createArtifactVersionId();
    const restoredVersionId = createArtifactVersionId();
    const artifact = {
      currentVersionId: restoredVersionId,
      id: artifactId,
      lifecycleStatus: 'active',
      projectId,
    };
    const versions = [
      {
        artifactId,
        content: 'private first draft',
        contentHash: hashContent('private first draft'),
        createdAt: updatedAt,
        id: importedVersionId,
        ordinal: 1,
        origin: {
          sourceContentHash: hashContent('private import'),
          sourcePath: '/Users/writer/private.md',
          type: 'import',
        },
      },
      {
        artifactId,
        content: 'private accepted draft',
        contentHash: hashContent('private accepted draft'),
        createdAt: updatedAt,
        id: acceptedVersionId,
        ordinal: 2,
        origin: {
          decisionId: createDecisionId(),
          proposalId: createRevisionProposalId(),
          type: 'proposal-acceptance',
        },
      },
      {
        artifactId,
        content: 'private first draft',
        contentHash: hashContent('private first draft'),
        createdAt: updatedAt,
        id: restoredVersionId,
        ordinal: 3,
        origin: {
          decisionId: createDecisionId(),
          sourceVersionId: importedVersionId,
          type: 'restore',
        },
      },
    ];
    (
      active as unknown as {
        artifacts: {
          get(id: typeof artifactId): typeof artifact | undefined;
          list(): readonly [];
          listVersions(id: typeof artifactId): typeof versions;
        };
      }
    ).artifacts = {
      get: (id) => (id === artifactId ? artifact : undefined),
      list: () => [],
      listVersions: () => versions,
    };
    const session = createProjectSession();
    session.activate(active);

    const history = session.listArtifactVersions?.({ artifactId, projectId });

    expect(history?.versions.map(({ ordinal }) => ordinal)).toEqual([3, 2, 1]);
    expect(history?.versions[0]?.source).toEqual({ sourceOrdinal: 1, type: 'restore' });
    expect(JSON.stringify(history)).not.toContain('private');
    expect(JSON.stringify(history)).not.toContain('/Users/');
    expect(JSON.stringify(history)).not.toContain('decisionId');
    expect(JSON.stringify(history)).not.toContain('proposalId');
    expect(JSON.stringify(history)).not.toContain('contentHash');
  });

  it('maps one restore request to the store while main derives result authority', async () => {
    const active = store('Northbound');
    const projectId = active.projects.get().id;
    const artifactId = createArtifactId();
    const sourceVersionId = createArtifactVersionId();
    const currentVersionId = createArtifactVersionId();
    const resultVersionId = createArtifactVersionId();
    const artifact = {
      currentVersionId,
      id: artifactId,
      lifecycleStatus: 'active',
      projectId,
      updatedAt,
    };
    const source = { artifactId, id: sourceVersionId, ordinal: 1 };
    const current = { artifactId, id: currentVersionId, ordinal: 2 };
    const restoreArtifactVersion = vi
      .fn<WritingProjectStore['restoreArtifactVersion']>()
      .mockResolvedValue(undefined);
    (
      active as unknown as {
        artifacts: {
          get(id: typeof artifactId): typeof artifact | undefined;
          getVersion(id: typeof sourceVersionId): typeof source | typeof current | undefined;
          list(): readonly [];
        };
        restoreArtifactVersion: typeof restoreArtifactVersion;
      }
    ).artifacts = {
      get: (id) => (id === artifactId ? artifact : undefined),
      getVersion: (id) =>
        id === sourceVersionId ? source : id === currentVersionId ? current : undefined,
      list: () => [],
    };
    (
      active as unknown as { restoreArtifactVersion: typeof restoreArtifactVersion }
    ).restoreArtifactVersion = restoreArtifactVersion;
    const session = createProjectSession({
      nextVersionId: () => resultVersionId,
      now: () => '2026-07-12T05:01:00.000Z',
    });
    session.activate(active);

    await expect(
      session.restoreArtifactVersion?.({
        artifactId,
        expectedCurrentVersionId: currentVersionId,
        projectId,
        sourceVersionId,
      }),
    ).resolves.toMatchObject({
      artifactId,
      ordinal: 3,
      projectId,
      sourceVersionId,
      status: 'restored',
      versionId: resultVersionId,
    });
    expect(restoreArtifactVersion).toHaveBeenCalledOnce();
    const submitted = restoreArtifactVersion.mock.calls[0]?.[0];
    expect(submitted).toMatchObject({
      artifactId,
      expectedCurrentVersionId: currentVersionId,
      restoredAt: '2026-07-12T05:01:00.000Z',
      resultVersionId,
      sourceVersionId,
    });
    expect(typeof submitted?.decisionId).toBe('string');
  });

  it('returns an idempotent result when an overlapping acceptance wins the store race', async () => {
    const active = store('Northbound');
    const projectId = active.projects.get().id;
    const proposalId = createRevisionProposalId();
    const artifactId = createArtifactId();
    const baseVersionId = createArtifactVersionId();
    const acceptedVersionId = createArtifactVersionId();
    const initialProposal = {
      baseVersionId,
      id: proposalId,
      projectId,
      status: 'proposed',
      targetArtifactId: artifactId,
      updatedAt,
    };
    const acceptedProposal = { ...initialProposal, status: 'accepted' };
    const readGraph = vi
      .fn()
      .mockReturnValueOnce({ artifactVersions: [], revisionProposals: [initialProposal] })
      .mockReturnValue({
        artifactVersions: [
          {
            id: acceptedVersionId,
            origin: { proposalId, type: 'proposal-acceptance' },
          },
        ],
        revisionProposals: [acceptedProposal],
      });
    (active as unknown as { readGraph: typeof readGraph }).readGraph = readGraph;
    (
      active as unknown as {
        acceptRevisionProposal: ReturnType<typeof vi.fn>;
      }
    ).acceptRevisionProposal = vi.fn().mockRejectedValue(new ProjectStoreError('write-conflict'));
    const session = createProjectSession({ now: () => updatedAt });
    session.activate(active);

    await expect(
      session.decideProposal({ action: 'accept', projectId, proposalId }),
    ).resolves.toEqual({
      action: 'accept',
      artifactId,
      outcome: 'already-applied',
      proposalId,
      proposalStatus: 'accepted',
      versionId: acceptedVersionId,
    });
  });

  it('lists active artifacts sorted by type, title, and id without exposing private metadata', () => {
    const active = store('Northbound');
    const project = active.projects.get();
    const artifacts = [
      ArtifactSchema.parse({
        artifactType: { key: 'scene-notes', label: 'Scene notes' },
        canonicalStatus: 'canonical',
        createdAt: updatedAt,
        currentVersionId: createArtifactVersionId(),
        id: createArtifactId(),
        kind: 'artifact',
        lifecycleStatus: 'active',
        projectId: project.id,
        relativePath: 'notes/arrival.md',
        schemaVersion: 1,
        title: 'Arrival',
        updatedAt,
      }),
      ArtifactSchema.parse({
        artifactType: BUILTIN_ARTIFACT_TYPES.outline,
        canonicalStatus: 'canonical',
        createdAt: updatedAt,
        currentVersionId: createArtifactVersionId(),
        id: createArtifactId(),
        kind: 'artifact',
        lifecycleStatus: 'active',
        projectId: project.id,
        relativePath: 'outline/beats.md',
        schemaVersion: 1,
        title: 'Beats',
        updatedAt,
      }),
      ArtifactSchema.parse({
        artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
        canonicalStatus: 'canonical',
        createdAt: updatedAt,
        currentVersionId: createArtifactVersionId(),
        id: createArtifactId(),
        kind: 'artifact',
        lifecycleStatus: 'archived',
        projectId: project.id,
        relativePath: 'archive/old.md',
        schemaVersion: 1,
        title: 'Old draft',
        updatedAt,
      }),
    ];
    (active.artifacts as unknown as { list(): unknown[] }).list = () => [
      artifacts[0],
      artifacts[2],
      artifacts[1],
    ];
    (active.artifactFiles as unknown as { list(): unknown[] }).list = () => [
      ...artifacts.map(({ id }) => ({ artifactId: id, status: 'present' })),
    ];
    const session = createProjectSession();
    session.activate(active);

    const inventory = session.listProjectArtifacts();
    expect(inventory).toMatchObject({
      artifacts: [
        { artifactId: artifacts[1]?.id, artifactType: BUILTIN_ARTIFACT_TYPES.outline },
        {
          artifactId: artifacts[0]?.id,
          artifactType: { key: 'scene-notes', label: 'Scene notes' },
        },
      ],
      projectId: project.id,
      status: 'ready',
    });
    expect(JSON.stringify(inventory)).not.toMatch(/relativePath|sourcePath|contentHash|content/iu);
  });

  it('reads only the requested active artifact with exact identity and content', () => {
    const active = store('Northbound');
    const project = active.projects.get();
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const artifact = ArtifactSchema.parse({
      artifactType: { key: 'scene-notes', label: 'Scene notes' },
      canonicalStatus: 'canonical',
      createdAt: updatedAt,
      currentVersionId: versionId,
      id: artifactId,
      kind: 'artifact',
      lifecycleStatus: 'active',
      projectId: project.id,
      relativePath: 'notes/arrival.md',
      schemaVersion: 1,
      title: 'Arrival',
      updatedAt,
    });
    const version = ArtifactVersionSchema.parse({
      artifactId,
      content: 'Exact private scene notes',
      contentHash: hashContent('Exact private scene notes'),
      createdAt: updatedAt,
      id: versionId,
      kind: 'artifact-version',
      ordinal: 1,
      origin: { type: 'writer-edit' },
      parentVersionId: null,
      projectId: project.id,
      schemaVersion: 1,
    });
    (
      active.artifacts as unknown as { get(id: string): unknown; getVersion(id: string): unknown }
    ).get = (id) => (id === artifactId ? artifact : undefined);
    (
      active.artifacts as unknown as { get(id: string): unknown; getVersion(id: string): unknown }
    ).getVersion = (id) => (id === versionId ? version : undefined);
    (active.artifactFiles as unknown as { get(id: string): unknown }).get = (id) =>
      id === artifactId ? { artifactId, status: 'present' } : undefined;
    const session = createProjectSession();
    session.activate(active);

    expect(session.readArtifact({ artifactId, projectId: project.id })).toEqual({
      artifactId,
      artifactType: { key: 'scene-notes', label: 'Scene notes' },
      availability: 'present',
      content: 'Exact private scene notes',
      projectId: project.id,
      projectState: 'ready',
      status: 'ready',
      title: 'Arrival',
      versionId,
    });
    expect(() =>
      session.readArtifact({ artifactId: createArtifactId(), projectId: project.id }),
    ).toThrow('ARTIFACT_UNAVAILABLE');
  });

  it('returns the expected inventory state for a closed project', () => {
    const session = createProjectSession();
    expect(session.listProjectArtifacts()).toEqual({ status: 'no-project' });
  });

  it('saves through the real coordinator and reopens the immutable version', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'writersblock-session-save-'));
    temporaryDirectories.push(directory);
    const project = ProjectSchema.parse({
      createdAt: updatedAt,
      description: null,
      id: createProjectId(),
      kind: 'project',
      name: 'Durable draft',
      schemaVersion: 1,
      updatedAt,
    });
    const artifactId = createArtifactId();
    const initialVersionId = createArtifactVersionId();
    const initialVersion = ArtifactVersionSchema.parse({
      artifactId,
      content: 'Opening',
      contentHash: hashContent('Opening'),
      createdAt: updatedAt,
      id: initialVersionId,
      kind: 'artifact-version',
      ordinal: 1,
      origin: { type: 'writer-edit' },
      parentVersionId: null,
      projectId: project.id,
      schemaVersion: 1,
    });
    const artifact = ArtifactSchema.parse({
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      canonicalStatus: 'canonical',
      createdAt: updatedAt,
      currentVersionId: initialVersion.id,
      id: artifactId,
      kind: 'artifact',
      lifecycleStatus: 'active',
      projectId: project.id,
      relativePath: 'manuscript/opening.md',
      schemaVersion: 1,
      title: 'Opening',
      updatedAt,
    });
    const store = createWritingProjectStore({ project, projectDirectory: directory });
    await store.createArtifact({ artifact, initialVersion });
    const savedVersionId = createArtifactVersionId();
    const session = createProjectSession({
      nextVersionId: () => savedVersionId,
      now: () => '2026-07-12T05:01:00.000Z',
    });
    session.activate(store);

    await expect(
      session.saveArtifact({
        artifactId,
        baseVersionId: initialVersion.id,
        content: '# Revised\n\nDurable prose.',
        projectId: project.id,
      }),
    ).resolves.toMatchObject({ status: 'saved', versionId: savedVersionId });
    await expect(
      session.saveArtifact({
        artifactId,
        baseVersionId: initialVersion.id,
        content: 'Stale overwrite',
        projectId: project.id,
      }),
    ).rejects.toMatchObject({ code: 'STALE_VERSION' });
    await expect(
      session.saveArtifact({
        artifactId,
        baseVersionId: savedVersionId,
        content: '# Revised\n\nDurable prose.',
        projectId: project.id,
      }),
    ).resolves.toMatchObject({ status: 'unchanged', versionId: savedVersionId });
    session.close();

    const reopenedStore = openWritingProjectStore({ projectDirectory: directory });
    const reopened = createProjectSession();
    reopened.activate(reopenedStore);
    expect(reopened.readArtifact({ artifactId, projectId: project.id })).toMatchObject({
      content: '# Revised\n\nDurable prose.',
      status: 'ready',
      versionId: savedVersionId,
    });
    expect(reopenedStore.artifacts.listVersions(artifactId)).toHaveLength(2);
    reopened.close();
  });

  it('clearly rejects close while a coordinated save is unfinished and succeeds afterward', async () => {
    const project = ProjectSchema.parse({
      createdAt: updatedAt,
      description: null,
      id: createProjectId(),
      kind: 'project',
      name: 'Pending save',
      schemaVersion: 1,
      updatedAt,
    });
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const artifact = ArtifactSchema.parse({
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      canonicalStatus: 'canonical',
      createdAt: updatedAt,
      currentVersionId: versionId,
      id: artifactId,
      kind: 'artifact',
      lifecycleStatus: 'active',
      projectId: project.id,
      relativePath: 'pending.md',
      schemaVersion: 1,
      title: 'Pending',
      updatedAt,
    });
    const version = ArtifactVersionSchema.parse({
      artifactId,
      content: 'Before',
      contentHash: hashContent('Before'),
      createdAt: updatedAt,
      id: versionId,
      kind: 'artifact-version',
      ordinal: 1,
      origin: { type: 'writer-edit' },
      parentVersionId: null,
      projectId: project.id,
      schemaVersion: 1,
    });
    let finish!: () => void;
    let pending = false;
    const commitArtifactVersion = vi.fn(() => {
      pending = true;
      return new Promise<void>((resolve) => {
        finish = () => {
          pending = false;
          resolve();
        };
      });
    });
    const close = vi.fn(() => {
      if (pending) throw new ProjectStoreError('store-busy');
    });
    const pendingStore = {
      artifactFiles: {
        get: () => ({ artifactId, status: 'present' }),
        list: () => [{ artifactId, status: 'present' }],
      },
      artifacts: {
        get: () => artifact,
        getVersion: () => version,
        list: () => [artifact],
      },
      close,
      commitArtifactVersion,
      projects: { get: () => project },
      reconciliation: { status: 'clean', changes: [], issues: [] },
      startup: { status: 'normal' },
    } as unknown as WritingProjectStore;
    const session = createProjectSession({
      nextVersionId: createArtifactVersionId,
      now: () => '2026-07-12T05:01:00.000Z',
    });
    session.activate(pendingStore);
    const saving = session.saveArtifact({
      artifactId,
      baseVersionId: versionId,
      content: 'After',
      projectId: project.id,
    });
    await Promise.resolve();

    expect(() => session.close()).toThrow('store-busy');
    expect(session.current()?.id).toBe(project.id);
    finish();
    await saving;
    expect(() => session.close()).not.toThrow();
  });

  it('closes the prior store once on replacement and closes idempotently', () => {
    const firstClose = vi.fn();
    const secondClose = vi.fn();
    const first = store('First', firstClose);
    const second = store('Second', secondClose);
    const session = createProjectSession();

    session.activate(first);
    session.activate(first);
    session.activate(second);
    expect(firstClose).toHaveBeenCalledTimes(1);
    expect(secondClose).not.toHaveBeenCalled();

    session.close();
    session.close();
    expect(secondClose).toHaveBeenCalledTimes(1);
    expect(session.current()).toBeUndefined();
  });

  it('keeps ownership when close fails so shutdown can retry', () => {
    const close = vi.fn().mockImplementationOnce(() => {
      throw new Error('busy');
    });
    const active = store('Retry close', close);
    const session = createProjectSession();
    session.activate(active);

    expect(() => session.close()).toThrow('busy');
    expect(session.current()?.name).toBe('Retry close');
    session.close();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('closes a rejected replacement when the active store cannot close', () => {
    const activeClose = vi.fn(() => {
      throw new Error('active busy');
    });
    const replacementClose = vi.fn();
    const active = store('Active', activeClose);
    const replacement = store('Replacement', replacementClose);
    const session = createProjectSession();
    session.activate(active);

    expect(() => session.activate(replacement)).toThrow('active busy');
    expect(replacementClose).toHaveBeenCalledTimes(1);
    expect(session.current()?.name).toBe('Active');
  });

  it('closes a candidate that cannot produce a bounded summary', () => {
    const close = vi.fn();
    const invalid = store('Invalid', close);
    const validProject = invalid.projects.get();
    (invalid.projects as { get(): unknown }).get = () => ({
      ...validProject,
      name: 'x'.repeat(241),
    });
    const session = createProjectSession();

    expect(() => session.activate(invalid)).toThrow();
    expect(close).toHaveBeenCalledTimes(1);
    expect(session.current()).toBeUndefined();
  });

  it('retains rejected candidates whose close must be retried', () => {
    const close = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('candidate busy');
      })
      .mockImplementationOnce(() => undefined);
    const invalid = store('Invalid', close);
    const validProject = invalid.projects.get();
    (invalid.projects as { get(): unknown }).get = () => ({
      ...validProject,
      name: 'x'.repeat(241),
    });
    const session = createProjectSession();

    expect(() => session.activate(invalid)).toThrow();
    session.close();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('retries a rejected replacement after both stores initially fail to close', () => {
    const activeClose = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('active busy');
      })
      .mockImplementationOnce(() => undefined);
    const replacementClose = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('replacement busy');
      })
      .mockImplementationOnce(() => undefined);
    const session = createProjectSession();
    session.activate(store('Active', activeClose));

    expect(() => session.activate(store('Replacement', replacementClose))).toThrow('active busy');
    session.close();
    expect(activeClose).toHaveBeenCalledTimes(2);
    expect(replacementClose).toHaveBeenCalledTimes(2);
  });
});
