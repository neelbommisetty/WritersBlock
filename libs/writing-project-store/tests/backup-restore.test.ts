import {
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createProjectId,
  ProjectSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import { digestOwnedRegularFile } from '../src/internal/backup-files.js';
import {
  restoreProjectBackup,
  type ProjectBackupRestorePhase,
} from '../src/internal/backup-restore.js';
import {
  inspectBackupCandidates,
  type VerifiedBackupCandidate,
} from '../src/internal/backup-candidates.js';
import {
  createProjectStoreRuntime,
  nodeProjectStoreDependencies,
  type ProjectDatabaseFactory,
  type ProjectFileSystem,
} from '../src/testing.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-restore-'));
  directories.push(directory);
  return directory;
}

function project() {
  const timestamp = TimestampSchema.parse('2026-07-11T16:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Recoverable novel',
    description: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

async function setupCorruptProject() {
  const directory = temporaryDirectory();
  const hidden = join(directory, '.writersblock');
  const database = join(hidden, 'project.sqlite3');
  const backups = join(hidden, 'backups');
  const markdown = join(directory, 'manuscript.md');
  const store = createProjectStoreRuntime(nodeProjectStoreDependencies).create({
    projectDirectory: directory,
    project: project(),
  });
  await store.createBackup();
  const manifest = store.manifest;
  store.close();
  const selection = inspectBackupCandidates({
    backupDirectory: backups,
    databases: nodeProjectStoreDependencies.databases,
    fileSystem: nodeProjectStoreDependencies.fileSystem,
    manifest,
  });
  if (selection.status !== 'selected') throw new Error('backup selection missing');
  const backupBytes = readFileSync(selection.candidate.absolutePath);
  writeFileSync(markdown, 'Canonical manuscript stays byte-identical.');
  writeFileSync(database, 'damaged primary evidence');
  writeFileSync(`${database}-wal`, 'damaged wal evidence');
  writeFileSync(`${database}-shm`, 'damaged shm evidence');
  return {
    directory,
    hidden,
    database,
    backups,
    markdown,
    manifest,
    candidate: selection.candidate,
    backupBytes,
  };
}

function restoreRequest(
  context: Awaited<ReturnType<typeof setupCorruptProject>>,
  options?: {
    readonly candidate?: VerifiedBackupCandidate;
    readonly attemptId?: string;
    readonly completedPhase?: (phase: ProjectBackupRestorePhase) => void;
    readonly fileSystem?: ProjectFileSystem;
    readonly databases?: ProjectDatabaseFactory;
  },
) {
  return {
    hiddenDirectory: context.hidden,
    databasePath: context.database,
    backupDirectory: context.backups,
    manifest: context.manifest,
    databases: options?.databases ?? nodeProjectStoreDependencies.databases,
    fileSystem: options?.fileSystem ?? nodeProjectStoreDependencies.fileSystem,
    candidate: options?.candidate,
    createAttemptId: () => (options?.attemptId ?? 'a'.repeat(32)) as never,
    completedPhase: options?.completedPhase,
  };
}

type RecoveryFileOperation =
  | { readonly kind: 'copy'; readonly source: string; readonly target: string }
  | { readonly kind: 'sync-owned'; readonly path: string }
  | { readonly kind: 'move' | 'publish'; readonly source: string; readonly target: string }
  | { readonly kind: 'unlink' | 'sync-directory'; readonly path: string };

function faultingFileSystem(predicate: (operation: RecoveryFileOperation) => boolean): {
  readonly fileSystem: ProjectFileSystem;
  readonly wasInjected: () => boolean;
} {
  const base = nodeProjectStoreDependencies.fileSystem;
  let injected = false;
  const after = (operation: RecoveryFileOperation) => {
    if (!injected && predicate(operation)) {
      injected = true;
      throw new Error('injected filesystem crash');
    }
  };
  return {
    fileSystem: {
      ...base,
      copyOwnedFileExclusive(source, target, expected, maxBytes) {
        const result = base.copyOwnedFileExclusive(source, target, expected, maxBytes);
        after({ kind: 'copy', source, target });
        return result;
      },
      syncOwnedFile(path, expected) {
        base.syncOwnedFile(path, expected);
        after({ kind: 'sync-owned', path });
      },
      moveOwnedFileExclusive(source, target, expected) {
        const result = base.moveOwnedFileExclusive(source, target, expected);
        after({ kind: 'move', source, target });
        return result;
      },
      publishOwnedFileExclusive(source, target) {
        const result = base.publishOwnedFileExclusive(source, target);
        after({ kind: 'publish', source, target });
        return result;
      },
      unlinkOwnedFile(path, expected) {
        base.unlinkOwnedFile(path, expected);
        after({ kind: 'unlink', path });
      },
      syncDirectory(path) {
        base.syncDirectory(path);
        after({ kind: 'sync-directory', path });
      },
    },
    wasInjected: () => injected,
  };
}

function expectEvidencePreserved(
  context: Awaited<ReturnType<typeof setupCorruptProject>>,
  attemptId: string,
): void {
  const quarantine = join(context.hidden, 'recovery', `restore-${attemptId}`, 'quarantine');
  expect(readFileSync(join(quarantine, 'original-project.sqlite3'), 'utf8')).toBe(
    'damaged primary evidence',
  );
  expect(readFileSync(join(quarantine, 'original-project.sqlite3-wal'), 'utf8')).toBe(
    'damaged wal evidence',
  );
  expect(readFileSync(join(quarantine, 'original-project.sqlite3-shm'), 'utf8')).toBe(
    'damaged shm evidence',
  );
  expect(readFileSync(context.candidate.absolutePath)).toEqual(context.backupBytes);
  expect(readFileSync(context.markdown, 'utf8')).toBe('Canonical manuscript stays byte-identical.');
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('resumable verified backup restore', () => {
  it('installs the verified snapshot and retains the complete damaged primary family', async () => {
    const context = await setupCorruptProject();
    const result = restoreProjectBackup(
      restoreRequest(context, { candidate: context.candidate, attemptId: '1'.repeat(32) }),
    );

    expect(result).toEqual({
      status: 'restored',
      attemptId: '1'.repeat(32),
      backup: context.candidate.summary,
      primaryPreserved: true,
    });
    expect(digestOwnedRegularFile(context.database).checksum).toBe(context.candidate.checksum);
    expect(existsSync(join(context.hidden, 'recovery', 'active.promoted.json'))).toBe(false);
    expect(existsSync(join(context.hidden, 'recovery', 'completed.json'))).toBe(false);
    expectEvidencePreserved(context, '1'.repeat(32));
  });

  const resumablePhases: readonly ProjectBackupRestorePhase[] = [
    'marker-staged',
    'database-quarantined',
    'wal-quarantined',
    'shm-quarantined',
    'marker-quarantined',
    'replacement-installed',
    'replacement-verified',
    'marker-promoted',
  ];

  for (const [index, interruptedPhase] of resumablePhases.entries()) {
    it(`resumes idempotently after ${interruptedPhase}`, async () => {
      const context = await setupCorruptProject();
      const attemptId = (index + 2).toString(16).repeat(32);
      expect(() =>
        restoreProjectBackup(
          restoreRequest(context, {
            candidate: context.candidate,
            attemptId,
            completedPhase(phase) {
              if (phase === interruptedPhase) throw new Error('injected crash');
            },
          }),
        ),
      ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));

      const result = restoreProjectBackup(restoreRequest(context, { attemptId }));
      expect(result.attemptId).toBe(attemptId);
      expect(digestOwnedRegularFile(context.database).checksum).toBe(context.candidate.checksum);
      expectEvidencePreserved(context, attemptId);
    });
  }

  it('preserves an abandoned pre-marker staged copy and retries with a new attempt', async () => {
    const context = await setupCorruptProject();
    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, {
          candidate: context.candidate,
          attemptId: 'b'.repeat(32),
          completedPhase(phase) {
            if (phase === 'staged-copy-verified') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    const abandoned = join(
      context.hidden,
      'recovery',
      `restore-${'b'.repeat(32)}`,
      'replacement.sqlite3',
    );
    const abandonedBytes = readFileSync(abandoned);

    restoreProjectBackup(
      restoreRequest(context, { candidate: context.candidate, attemptId: 'c'.repeat(32) }),
    );
    expect(readFileSync(abandoned)).toEqual(abandonedBytes);
    expectEvidencePreserved(context, 'c'.repeat(32));
  });

  it('resumes a durable staged marker during production startup without the source backup', async () => {
    const context = await setupCorruptProject();
    const attemptId = 'f'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, {
          candidate: context.candidate,
          attemptId,
          completedPhase(phase) {
            if (phase === 'marker-staged') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    unlinkSync(context.candidate.absolutePath);

    const reopened = createProjectStoreRuntime(nodeProjectStoreDependencies).open({
      projectDirectory: context.directory,
    });
    expect(reopened.projects.get().id).toBe(context.manifest.project.id);
    reopened.close();
    expect(existsSync(join(context.hidden, 'recovery', 'active.promoted.json'))).toBe(false);
    const quarantine = join(context.hidden, 'recovery', `restore-${attemptId}`, 'quarantine');
    expect(readFileSync(join(quarantine, 'original-project.sqlite3'), 'utf8')).toBe(
      'damaged primary evidence',
    );
    expect(readFileSync(join(quarantine, 'original-project.sqlite3-wal'), 'utf8')).toBe(
      'damaged wal evidence',
    );
    expect(readFileSync(join(quarantine, 'original-project.sqlite3-shm'), 'utf8')).toBe(
      'damaged shm evidence',
    );
    expect(readFileSync(context.markdown, 'utf8')).toBe(
      'Canonical manuscript stays byte-identical.',
    );
  });

  it('resumes no-replace marker, quarantine, and install link intermediates', async () => {
    const markerContext = await setupCorruptProject();
    const markerAttempt = '9'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(markerContext, {
          candidate: markerContext.candidate,
          attemptId: markerAttempt,
          completedPhase(phase) {
            if (phase === 'marker-staged') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow();
    const recovery = join(markerContext.hidden, 'recovery');
    linkSync(join(recovery, 'active.staged.json'), join(recovery, 'active.staged.tmp'));
    restoreProjectBackup(restoreRequest(markerContext, { attemptId: markerAttempt }));
    expectEvidencePreserved(markerContext, markerAttempt);

    const quarantineContext = await setupCorruptProject();
    const quarantineAttempt = '8'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(quarantineContext, {
          candidate: quarantineContext.candidate,
          attemptId: quarantineAttempt,
          completedPhase(phase) {
            if (phase === 'marker-staged') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow();
    const quarantineTarget = join(
      quarantineContext.hidden,
      'recovery',
      `restore-${quarantineAttempt}`,
      'quarantine',
      'original-project.sqlite3',
    );
    linkSync(quarantineContext.database, quarantineTarget);
    restoreProjectBackup(restoreRequest(quarantineContext, { attemptId: quarantineAttempt }));
    expectEvidencePreserved(quarantineContext, quarantineAttempt);

    const installContext = await setupCorruptProject();
    const installAttempt = '7'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(installContext, {
          candidate: installContext.candidate,
          attemptId: installAttempt,
          completedPhase(phase) {
            if (phase === 'marker-quarantined') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow();
    const staged = join(
      installContext.hidden,
      'recovery',
      `restore-${installAttempt}`,
      'replacement.sqlite3',
    );
    linkSync(staged, installContext.database);
    restoreProjectBackup(restoreRequest(installContext, { attemptId: installAttempt }));
    expectEvidencePreserved(installContext, installAttempt);
  });

  it('uses the durable completion record to finish interrupted marker cleanup', async () => {
    const context = await setupCorruptProject();
    const attemptId = '6'.repeat(32);
    const base = nodeProjectStoreDependencies.fileSystem;
    let injected = false;
    const fileSystem: ProjectFileSystem = {
      ...base,
      unlinkOwnedFile(path, expected) {
        base.unlinkOwnedFile(path, expected);
        if (!injected && path.endsWith('active.staged.json')) {
          injected = true;
          throw new Error('injected cleanup crash');
        }
      },
    };
    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, {
          candidate: context.candidate,
          attemptId,
          fileSystem,
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    expect(existsSync(join(context.hidden, 'recovery', 'completed.json'))).toBe(true);

    restoreProjectBackup(restoreRequest(context, { attemptId }));
    expect(existsSync(join(context.hidden, 'recovery', 'completed.json'))).toBe(false);
    expectEvidencePreserved(context, attemptId);
  });

  for (const [markerBoundary, attemptCharacter] of [
    ['writeUtf8Exclusive', 'a'],
    ['syncOwnedFile', 'b'],
    ['publishOwnedFileExclusive', 'c'],
    ['syncDirectory', 'd'],
  ] as const) {
    it(`resumes after the durable marker ${markerBoundary} boundary`, async () => {
      const context = await setupCorruptProject();
      const attemptId = attemptCharacter.repeat(32);
      const base = nodeProjectStoreDependencies.fileSystem;
      let injected = false;
      const fileSystem: ProjectFileSystem = {
        ...base,
        [markerBoundary](...args: never[]) {
          const result = (base[markerBoundary] as (...values: never[]) => unknown)(...args);
          const markerPublished = existsSync(
            join(context.hidden, 'recovery', 'active.staged.json'),
          );
          const markerTemporary = existsSync(join(context.hidden, 'recovery', 'active.staged.tmp'));
          if (!injected && (markerPublished || markerTemporary)) {
            injected = true;
            throw new Error('injected marker durability crash');
          }
          return result;
        },
      } as ProjectFileSystem;
      expect(() =>
        restoreProjectBackup(
          restoreRequest(context, {
            candidate: context.candidate,
            attemptId,
            fileSystem,
          }),
        ),
      ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));

      restoreProjectBackup(restoreRequest(context, { attemptId }));
      expectEvidencePreserved(context, attemptId);
    });
  }

  it('rejects unsafe sidecars and quarantine destinations without following them', async () => {
    const sidecarContext = await setupCorruptProject();
    const external = join(temporaryDirectory(), 'external-wal');
    writeFileSync(external, 'external evidence');
    unlinkSync(`${sidecarContext.database}-wal`);
    symlinkSync(external, `${sidecarContext.database}-wal`);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(sidecarContext, {
          candidate: sidecarContext.candidate,
          attemptId: '4'.repeat(32),
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    expect(readFileSync(external, 'utf8')).toBe('external evidence');

    const quarantineContext = await setupCorruptProject();
    const attemptId = '5'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(quarantineContext, {
          candidate: quarantineContext.candidate,
          attemptId,
          completedPhase(phase) {
            if (phase === 'marker-staged') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow();
    const quarantineTarget = join(
      quarantineContext.hidden,
      'recovery',
      `restore-${attemptId}`,
      'quarantine',
      'original-project.sqlite3',
    );
    symlinkSync(external, quarantineTarget);
    expect(() => restoreProjectBackup(restoreRequest(quarantineContext, { attemptId }))).toThrow(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    expect(readFileSync(external, 'utf8')).toBe('external evidence');
    expect(readFileSync(quarantineContext.database, 'utf8')).toBe('damaged primary evidence');
  });

  it('detects same-size original mutation even when mtime is restored', async () => {
    const context = await setupCorruptProject();
    const attemptId = '3'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, {
          candidate: context.candidate,
          attemptId,
          completedPhase(phase) {
            if (phase === 'marker-staged') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow();
    const before = statSync(context.database);
    const original = readFileSync(context.database);
    writeFileSync(context.database, Buffer.alloc(original.length, 0x78));
    utimesSync(context.database, before.atime, before.mtime);

    expect(() => restoreProjectBackup(restoreRequest(context, { attemptId }))).toThrow(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    const quarantined = join(
      context.hidden,
      'recovery',
      `restore-${attemptId}`,
      'quarantine',
      'original-project.sqlite3',
    );
    if (existsSync(quarantined)) {
      expect(readFileSync(quarantined)).toEqual(Buffer.alloc(original.length, 0x78));
    } else {
      expect(readFileSync(context.database)).toEqual(Buffer.alloc(original.length, 0x78));
    }
    expect(readFileSync(context.markdown, 'utf8')).toBe(
      'Canonical manuscript stays byte-identical.',
    );
  });

  it('resumes across every privileged filesystem durability boundary', async () => {
    type BoundaryCase = {
      readonly name: string;
      readonly preMarker?: boolean;
      readonly completedWithoutMarker?: boolean;
      readonly predicate: (
        context: Awaited<ReturnType<typeof setupCorruptProject>>,
      ) => (operation: RecoveryFileOperation) => boolean;
    };
    const quarantineSync = (occurrence: number) => () => {
      let observed = 0;
      return (operation: RecoveryFileOperation) =>
        operation.kind === 'sync-directory' &&
        operation.path.endsWith('/quarantine') &&
        ++observed === occurrence;
    };
    const cases: readonly BoundaryCase[] = [
      {
        name: 'staged copy',
        preMarker: true,
        predicate: () => (operation) => operation.kind === 'copy',
      },
      {
        name: 'staged file fsync',
        preMarker: true,
        predicate: () => (operation) =>
          operation.kind === 'sync-owned' && operation.path.endsWith('/replacement.sqlite3'),
      },
      ...(['database', 'wal', 'shm'] as const).map((member) => ({
        name: `${member} quarantine move`,
        predicate: () => (operation: RecoveryFileOperation) =>
          operation.kind === 'move' &&
          operation.target.endsWith(
            member === 'database'
              ? '/original-project.sqlite3'
              : `/original-project.sqlite3-${member}`,
          ),
      })),
      ...([1, 2, 3] as const).map((occurrence) => ({
        name: `quarantine directory fsync ${occurrence}`,
        predicate: quarantineSync(occurrence),
      })),
      {
        name: 'replacement install move',
        predicate: (context) => (operation) =>
          operation.kind === 'move' && operation.target === context.database,
      },
      {
        name: 'replacement file fsync',
        predicate: (context) => (operation) =>
          operation.kind === 'sync-owned' && operation.path === context.database,
      },
      {
        name: 'replacement parent fsync',
        predicate: (context) => (operation) =>
          operation.kind === 'sync-directory' &&
          operation.path === context.hidden &&
          existsSync(context.database) &&
          existsSync(
            join(
              context.hidden,
              'recovery',
              `restore-${'1'.repeat(32)}`,
              'quarantine',
              'original-project.sqlite3',
            ),
          ) &&
          !existsSync(
            join(context.hidden, 'recovery', `restore-${'1'.repeat(32)}`, 'replacement.sqlite3'),
          ),
      },
      ...(['staged', 'quarantined', 'promoted'] as const).flatMap((phase) => [
        {
          name: `${phase} marker file fsync`,
          predicate: () => (operation: RecoveryFileOperation) =>
            operation.kind === 'sync-owned' && operation.path.endsWith(`/active.${phase}.tmp`),
        },
        {
          name: `${phase} marker directory fsync`,
          predicate:
            (context: Awaited<ReturnType<typeof setupCorruptProject>>) =>
            (operation: RecoveryFileOperation) =>
              operation.kind === 'sync-directory' &&
              operation.path === join(context.hidden, 'recovery') &&
              existsSync(join(context.hidden, 'recovery', `active.${phase}.json`)),
        },
      ]),
      ...(['quarantined', 'promoted'] as const).map((phase) => ({
        name: `${phase} marker publication`,
        predicate: () => (operation: RecoveryFileOperation) =>
          operation.kind === 'publish' && operation.target.endsWith(`active.${phase}.json`),
      })),
      {
        name: 'completion file fsync',
        predicate: () => (operation) =>
          operation.kind === 'sync-owned' && operation.path.endsWith('/completed.tmp'),
      },
      {
        name: 'completion publication directory fsync',
        predicate: (context) => (operation) =>
          operation.kind === 'sync-directory' &&
          operation.path === join(context.hidden, 'recovery') &&
          existsSync(join(context.hidden, 'recovery', 'completed.json')),
      },
      {
        name: 'completion publication',
        predicate: () => (operation) =>
          operation.kind === 'publish' && operation.target.endsWith('/completed.json'),
      },
      {
        name: 'completion unlink',
        completedWithoutMarker: true,
        predicate: () => (operation) =>
          operation.kind === 'unlink' && operation.path.endsWith('/completed.json'),
      },
      {
        name: 'completion directory fsync',
        completedWithoutMarker: true,
        predicate: () => {
          let completionRemoved = false;
          return (operation) => {
            if (operation.kind === 'unlink' && operation.path.endsWith('/completed.json')) {
              completionRemoved = true;
              return false;
            }
            return completionRemoved && operation.kind === 'sync-directory';
          };
        },
      },
    ];

    for (const boundary of cases) {
      const context = await setupCorruptProject();
      const attemptId = '1'.repeat(32);
      const harness = faultingFileSystem(boundary.predicate(context));
      expect(
        () =>
          restoreProjectBackup(
            restoreRequest(context, {
              candidate: context.candidate,
              attemptId,
              fileSystem: harness.fileSystem,
            }),
          ),
        boundary.name,
      ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
      expect(harness.wasInjected(), boundary.name).toBe(true);

      let evidenceAttempt = attemptId;
      if (boundary.completedWithoutMarker) {
        const store = createProjectStoreRuntime(nodeProjectStoreDependencies).open({
          projectDirectory: context.directory,
        });
        store.close();
      } else if (boundary.preMarker) {
        evidenceAttempt = '2'.repeat(32);
        restoreProjectBackup(
          restoreRequest(context, {
            candidate: context.candidate,
            attemptId: evidenceAttempt,
          }),
        );
      } else {
        restoreProjectBackup(restoreRequest(context, { attemptId }));
      }
      expectEvidencePreserved(context, evidenceAttempt);
    }
  }, 60_000);

  it('resumes when installed-primary validation is interrupted', async () => {
    const context = await setupCorruptProject();
    const attemptId = '0'.repeat(32);
    const base = nodeProjectStoreDependencies.databases;
    let injected = false;
    const databases: ProjectDatabaseFactory = {
      ...base,
      openReadOnly(path) {
        if (
          !injected &&
          path === context.database &&
          existsSync(
            join(
              context.hidden,
              'recovery',
              `restore-${attemptId}`,
              'quarantine',
              'original-project.sqlite3',
            ),
          )
        ) {
          injected = true;
          throw new Error('injected validation crash');
        }
        return base.openReadOnly(path);
      },
    };
    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, {
          candidate: context.candidate,
          attemptId,
          databases,
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    expect(injected).toBe(true);

    restoreProjectBackup(restoreRequest(context, { attemptId }));
    expectEvidencePreserved(context, attemptId);
  });

  it('fails closed on a symlinked marker without deleting evidence or touching Markdown', async () => {
    const context = await setupCorruptProject();
    const recovery = join(context.hidden, 'recovery');
    nodeProjectStoreDependencies.fileSystem.makeDirectoryExclusive(recovery);
    const external = join(temporaryDirectory(), 'external.json');
    writeFileSync(external, '{}');
    symlinkSync(external, join(recovery, 'active.staged.json'));
    const markdownBefore = readFileSync(context.markdown);

    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, { candidate: context.candidate, attemptId: 'd'.repeat(32) }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    expect(readFileSync(external, 'utf8')).toBe('{}');
    expect(readFileSync(context.markdown)).toEqual(markdownBefore);
    expect(readFileSync(context.candidate.absolutePath)).toEqual(context.backupBytes);
  });

  it('fails closed when contradictory primary evidence appears during resume', async () => {
    const context = await setupCorruptProject();
    const attemptId = 'e'.repeat(32);
    expect(() =>
      restoreProjectBackup(
        restoreRequest(context, {
          candidate: context.candidate,
          attemptId,
          completedPhase(phase) {
            if (phase === 'database-quarantined') throw new Error('injected crash');
          },
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'store-recovery-required' }));
    writeFileSync(context.database, 'unexpected competing primary');

    expect(() => restoreProjectBackup(restoreRequest(context, { attemptId }))).toThrow(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    const quarantine = join(context.hidden, 'recovery', `restore-${attemptId}`, 'quarantine');
    expect(readFileSync(join(quarantine, 'original-project.sqlite3'), 'utf8')).toBe(
      'damaged primary evidence',
    );
    expect(readFileSync(`${context.database}-wal`, 'utf8')).toBe('damaged wal evidence');
    expect(readFileSync(`${context.database}-shm`, 'utf8')).toBe('damaged shm evidence');
    expect(readFileSync(context.candidate.absolutePath)).toEqual(context.backupBytes);
    expect(readFileSync(context.markdown, 'utf8')).toBe(
      'Canonical manuscript stays byte-identical.',
    );
    expect(readFileSync(context.database, 'utf8')).toBe('unexpected competing primary');
  });
});
