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

  it('reads the first active manuscript deterministically without exposing privileged metadata', () => {
    const active = store('Northbound');
    const firstId = createArtifactId();
    const secondId = createArtifactId();
    const firstVersionId = createArtifactVersionId();
    const secondVersionId = createArtifactVersionId();
    const first = {
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      currentVersionId: firstVersionId,
      id: firstId < secondId ? firstId : secondId,
      lifecycleStatus: 'active',
      title: 'First chapter',
    };
    const second = {
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      currentVersionId: secondVersionId,
      id: firstId < secondId ? secondId : firstId,
      lifecycleStatus: 'active',
      title: 'Second chapter',
    };
    const content = '# First\n\nParagraph with **weight**.';
    (active.artifacts as unknown as { list(): unknown[]; getVersion(id: string): unknown }).list =
      () => [second, first];
    (
      active.artifacts as unknown as { list(): unknown[]; getVersion(id: string): unknown }
    ).getVersion = (id) => ({ content: id === first.currentVersionId ? content : 'Second', id });
    (active.artifactFiles as unknown as { list(): unknown[] }).list = () => [
      { artifactId: first.id, status: 'present' },
      { artifactId: second.id, status: 'present' },
    ];
    const session = createProjectSession();
    session.activate(active);

    const snapshot = session.readActiveManuscript();
    expect(snapshot).toMatchObject({
      artifactId: first.id,
      content,
      status: 'ready',
      title: 'First chapter',
    });
    expect(JSON.stringify(snapshot)).not.toMatch(/relativePath|sourcePath|contentHash/iu);
  });

  it('returns expected empty states for closed projects and projects without manuscripts', () => {
    const session = createProjectSession();
    expect(session.readActiveManuscript()).toEqual({ status: 'no-project' });
    session.activate(store('Empty'));
    expect(session.readActiveManuscript()).toEqual({ status: 'no-manuscript' });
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
      session.saveActiveManuscript({
        artifactId,
        baseVersionId: initialVersion.id,
        content: '# Revised\n\nDurable prose.',
        projectId: project.id,
      }),
    ).resolves.toMatchObject({ status: 'saved', versionId: savedVersionId });
    await expect(
      session.saveActiveManuscript({
        artifactId,
        baseVersionId: initialVersion.id,
        content: 'Stale overwrite',
        projectId: project.id,
      }),
    ).rejects.toMatchObject({ code: 'STALE_VERSION' });
    await expect(
      session.saveActiveManuscript({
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
    expect(reopened.readActiveManuscript()).toMatchObject({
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
    const saving = session.saveActiveManuscript({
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
