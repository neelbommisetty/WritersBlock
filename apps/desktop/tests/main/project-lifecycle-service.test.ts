import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ProjectStoreError, type WritingProjectStore } from '@writers-block/writing-project-store';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ProjectLifecycleError,
  createProjectLifecycleService,
} from '../../src/main/project-lifecycle-service.js';
import { createProjectSession, type ProjectSession } from '../../src/main/project-session.js';
import {
  createNodeRecentProjectRepository,
  type RecentProjectRepository,
} from '../../src/main/recent-projects.js';

const directories: string[] = [];

function temporaryDirectory(label: string): string {
  const directory = mkdtempSync(join(tmpdir(), `writersblock-${label}-`));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('project lifecycle service', () => {
  it('creates, opens, and reopens a recent project through the public store', () => {
    const projectDirectory = temporaryDirectory('lifecycle-project');
    const recent = createNodeRecentProjectRepository(temporaryDirectory('lifecycle-preferences'));
    const service = createProjectLifecycleService({
      now: () => '2026-07-12T06:00:00.000Z',
      recentProjects: recent,
      session: createProjectSession(),
    });

    const created = service.create({
      description: 'A rail journey.',
      directoryPath: projectDirectory,
      name: 'Northbound',
    });
    expect(created).toEqual(
      expect.objectContaining({
        artifactCount: 0,
        missingArtifactCount: 0,
        name: 'Northbound',
        reconciliationStatus: 'clean',
      }),
    );
    expect(readFileSync(join(projectDirectory, 'writersblock.json'), 'utf8')).toContain(created.id);

    service.close();
    expect(service.open(projectDirectory)).toEqual(created);
    service.close();
    expect(service.openRecent()).toEqual(created);
    service.close();
  });

  it('rejects non-empty and unavailable creation destinations without partial stores', () => {
    const root = temporaryDirectory('lifecycle-destination');
    const nonempty = join(root, 'nonempty');
    mkdirSync(nonempty);
    writeFileSync(join(nonempty, 'existing.md'), 'existing');
    const service = createProjectLifecycleService({
      recentProjects: createNodeRecentProjectRepository(join(root, 'preferences')),
      session: createProjectSession(),
    });

    expect(() =>
      service.create({ description: null, directoryPath: nonempty, name: 'Blocked' }),
    ).toThrowError(
      expect.objectContaining({
        code: 'DESTINATION_EXISTS',
        recoveryAction: 'choose-another-folder',
      }),
    );
    expect(() =>
      service.create({ description: null, directoryPath: join(root, 'missing'), name: 'Missing' }),
    ).toThrowError(expect.objectContaining({ code: 'DIRECTORY_UNAVAILABLE' }));
    expect(readFileSync(join(nonempty, 'existing.md'), 'utf8')).toBe('existing');
  });

  it.each([
    ['project-not-found', 'PROJECT_INVALID', 'choose-another-folder'],
    ['store-version-newer', 'PROJECT_NEWER', 'update-app'],
    ['store-locked', 'PROJECT_LOCKED', 'retry'],
    ['store-corrupt', 'PROJECT_CORRUPT', 'review-files'],
    ['store-io-failed', 'DIRECTORY_UNAVAILABLE', 'retry'],
  ] as const)('maps %s to a bounded onboarding failure', (storeCode, code, recoveryAction) => {
    const service = createProjectLifecycleService({
      recentProjects: memoryRecent(),
      session: emptySession(),
      stores: {
        create: vi.fn<() => WritingProjectStore>(),
        open() {
          throw new ProjectStoreError(storeCode);
        },
      },
    });

    expect(() => service.open('/tmp/project')).toThrowError(
      expect.objectContaining({ code, message: code, recoveryAction }),
    );
  });

  it('clears invalid recent state and emits one terminal event per operation', () => {
    const recent = memoryRecent('/tmp/missing-project');
    const attempt = { failed: vi.fn(), succeeded: vi.fn() };
    const events = { beginProject: vi.fn(() => attempt) };
    const service = createProjectLifecycleService({
      events,
      recentProjects: recent,
      session: emptySession(),
      stores: {
        create: vi.fn<() => WritingProjectStore>(),
        open() {
          throw new ProjectStoreError('project-not-found');
        },
      },
    });

    expect(() => service.openRecent()).toThrowError(ProjectLifecycleError);
    expect(recent.load()).toBeUndefined();
    expect(events.beginProject).toHaveBeenCalledWith('recent');
    expect(attempt.failed).toHaveBeenCalledWith('PROJECT_INVALID');
    expect(attempt.succeeded).not.toHaveBeenCalled();
  });

  it('retains a recent project across transient lock failures', () => {
    const recent = memoryRecent('/tmp/locked-project');
    const service = createProjectLifecycleService({
      recentProjects: recent,
      session: emptySession(),
      stores: {
        create: vi.fn<() => WritingProjectStore>(),
        open() {
          throw new ProjectStoreError('store-locked');
        },
      },
    });

    expect(() => service.openRecent()).toThrowError(
      expect.objectContaining({ code: 'PROJECT_LOCKED' }),
    );
    expect(recent.load()).toBe('/tmp/locked-project');
  });

  it('activates and remembers a published import without emitting an open event', () => {
    const imported = temporaryDirectory('published-import');
    const recent = memoryRecent();
    const session = emptySession();
    const summary = { id: 'project-id' } as never;
    const activate = vi.fn(() => summary);
    session.activate = activate;
    const store = {} as WritingProjectStore;
    const events = { beginProject: vi.fn() };
    const service = createProjectLifecycleService({
      events,
      recentProjects: recent,
      session,
      stores: {
        create: vi.fn<() => WritingProjectStore>(),
        open: vi.fn(() => store),
      },
    });

    expect(service.activateImported(imported)).toBe(summary);
    expect(activate).toHaveBeenCalledWith(store);
    expect(recent.load()).toBe(imported);
    expect(events.beginProject).not.toHaveBeenCalled();
  });
});

function emptySession(): ProjectSession {
  return {
    activate: vi.fn(),
    close: vi.fn(),
    createProjectReadTools: vi.fn(),
    current: vi.fn(),
    decideProposal: vi.fn(),
    hasPendingSave: vi.fn(() => false),
    listProjectArtifacts: vi.fn(),
    recordAgentExchange: vi.fn(),
    readArtifact: vi.fn(),
    saveArtifact: vi.fn(),
    waitForPendingSaves: vi.fn(() => Promise.resolve()),
  };
}

function memoryRecent(initial?: string): RecentProjectRepository {
  let value = initial;
  return {
    clear() {
      value = undefined;
    },
    load() {
      return value;
    },
    save(next) {
      value = next;
    },
  };
}
