import {
  BUILTIN_ARTIFACT_TYPES,
  ProjectSchema,
  TimestampSchema,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import type { WritingProjectStore } from '@writers-block/writing-project-store';
import { describe, expect, it, vi } from 'vitest';

import { createProjectSession } from '../../src/main/project-session.js';

const updatedAt = TimestampSchema.parse('2026-07-12T05:00:00.000Z');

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
