import { basename, dirname, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { ProjectIdSchema } from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { ProjectBackupIdSchema } from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import type { ProjectManifest } from '../manifest.js';
import { digestOwnedRegularFile } from './backup-files.js';
import {
  inspectBackupCandidate,
  type InspectBackupCandidatesRequest,
  type ProjectBackupCandidateSummary,
  type VerifiedBackupCandidate,
} from './backup-candidates.js';
import { backupFinalFileName, MAX_BACKUP_FILE_BYTES } from './backup-policy.js';
import { configureReadOnlyConnection } from './database-connections.js';
import { verifyProjectDatabaseReadOnly } from './database-verification.js';
import type { OwnedFileIdentity, ProjectDatabaseFactory, ProjectFileSystem } from './ports.js';

const RESTORE_MARKER_FORMAT = 'writersblock-restore';
const RESTORE_MARKER_VERSION = 1;
const MAX_RESTORE_MARKER_BYTES = 16 * 1024;

const ProjectRecoveryAttemptIdSchema = z
  .string()
  .regex(/^[0-9a-f]{32}$/u)
  .brand<'ProjectRecoveryAttemptId'>();

type ProjectRecoveryAttemptId = z.infer<typeof ProjectRecoveryAttemptIdSchema>;

export interface ProjectBackupRestoreResult {
  readonly status: 'restored';
  readonly attemptId: ProjectRecoveryAttemptId;
  readonly backup: ProjectBackupCandidateSummary;
  readonly primaryPreserved: boolean;
}

const OwnedFileIdentitySchema = z
  .object({
    device: z.number().int().nonnegative().safe(),
    inode: z.number().int().nonnegative().safe(),
    byteSize: z.number().int().nonnegative().safe(),
    modifiedTimeMs: z.number().nonnegative().finite(),
  })
  .strict();

const OriginalMemberSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('missing') }).strict(),
  z
    .object({
      status: z.literal('present'),
      identity: OwnedFileIdentitySchema,
      checksum: z.string().regex(/^sha256:[0-9a-f]{64}$/u),
    })
    .strict(),
]);

const RestoreMarkerSchema = z
  .object({
    format: z.literal(RESTORE_MARKER_FORMAT),
    version: z.literal(RESTORE_MARKER_VERSION),
    attemptId: ProjectRecoveryAttemptIdSchema,
    projectId: ProjectIdSchema,
    candidate: z
      .object({
        id: ProjectBackupIdSchema,
        checksum: z.string().regex(/^sha256:[0-9a-f]{64}$/u),
        schemaVersion: z.number().int().positive().safe(),
        storeRevision: z.number().int().nonnegative().safe(),
        byteSize: z.number().int().positive().max(MAX_BACKUP_FILE_BYTES).safe(),
      })
      .strict(),
    stagedIdentity: OwnedFileIdentitySchema,
    originals: z
      .object({
        database: OriginalMemberSchema,
        wal: OriginalMemberSchema,
        shm: OriginalMemberSchema,
      })
      .strict(),
    phase: z.enum(['staged', 'quarantined', 'promoted']),
  })
  .strict();

type RestoreMarker = z.infer<typeof RestoreMarkerSchema>;
type OriginalMember = z.infer<typeof OriginalMemberSchema>;
type RestoreMemberName = keyof RestoreMarker['originals'];

export type ProjectBackupRestorePhase =
  | 'staged-copy-verified'
  | 'marker-staged'
  | 'database-quarantined'
  | 'wal-quarantined'
  | 'shm-quarantined'
  | 'marker-quarantined'
  | 'replacement-installed'
  | 'replacement-verified'
  | 'marker-promoted'
  | 'marker-removed';

export interface RestoreProjectBackupRequest {
  readonly hiddenDirectory: string;
  readonly databasePath: string;
  readonly backupDirectory: string;
  readonly manifest: ProjectManifest;
  readonly databases: ProjectDatabaseFactory;
  readonly fileSystem: ProjectFileSystem;
  readonly candidate?: VerifiedBackupCandidate;
  readonly createAttemptId: () => string;
  readonly completedPhase?: (phase: ProjectBackupRestorePhase) => void;
}

interface RestorePaths {
  readonly recoveryDirectory: string;
  readonly phaseMarkers: Record<RestoreMarker['phase'], string>;
  readonly phaseTemporaries: Record<RestoreMarker['phase'], string>;
  readonly completionMarker: string;
  readonly completionTemporary: string;
  readonly attemptDirectory: string;
  readonly quarantineDirectory: string;
  readonly stagedDatabase: string;
  readonly quarantined: Record<RestoreMemberName, string>;
}

function pathsFor(request: RestoreProjectBackupRequest, attemptId: string): RestorePaths {
  const recoveryDirectory = join(request.hiddenDirectory, 'recovery');
  const attemptDirectory = join(recoveryDirectory, `restore-${attemptId}`);
  const quarantineDirectory = join(attemptDirectory, 'quarantine');
  return {
    recoveryDirectory,
    phaseMarkers: {
      staged: join(recoveryDirectory, 'active.staged.json'),
      quarantined: join(recoveryDirectory, 'active.quarantined.json'),
      promoted: join(recoveryDirectory, 'active.promoted.json'),
    },
    phaseTemporaries: {
      staged: join(recoveryDirectory, 'active.staged.tmp'),
      quarantined: join(recoveryDirectory, 'active.quarantined.tmp'),
      promoted: join(recoveryDirectory, 'active.promoted.tmp'),
    },
    completionMarker: join(recoveryDirectory, 'completed.json'),
    completionTemporary: join(recoveryDirectory, 'completed.tmp'),
    attemptDirectory,
    quarantineDirectory,
    stagedDatabase: join(attemptDirectory, 'replacement.sqlite3'),
    quarantined: {
      database: join(quarantineDirectory, 'original-project.sqlite3'),
      wal: join(quarantineDirectory, 'original-project.sqlite3-wal'),
      shm: join(quarantineDirectory, 'original-project.sqlite3-shm'),
    },
  };
}

function sourcePath(request: RestoreProjectBackupRequest, member: RestoreMemberName): string {
  if (member === 'database') return request.databasePath;
  return `${request.databasePath}-${member}`;
}

function sameIdentity(actual: OwnedFileIdentity | undefined, expected: OwnedFileIdentity): boolean {
  return (
    actual !== undefined &&
    actual.device === expected.device &&
    actual.inode === expected.inode &&
    actual.byteSize === expected.byteSize &&
    actual.modifiedTimeMs === expected.modifiedTimeMs
  );
}

function toOwnedIdentity(value: OwnedFileIdentity): OwnedFileIdentity {
  return {
    device: value.device,
    inode: value.inode,
    byteSize: value.byteSize,
    modifiedTimeMs: value.modifiedTimeMs,
  };
}

function recoveryRequired(): never {
  throw new ProjectStoreError('store-recovery-required');
}

function closeNoThrow(database: DatabaseSync | undefined): void {
  try {
    database?.close();
  } catch {
    // Preserve the bounded recovery outcome.
  }
}

function databaseVersion(database: DatabaseSync): number {
  const value = database.prepare('PRAGMA user_version').get()?.user_version;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) recoveryRequired();
  return value;
}

function parseMarker(content: string): RestoreMarker {
  try {
    return RestoreMarkerSchema.parse(JSON.parse(content));
  } catch {
    recoveryRequired();
  }
}

function markerJson(marker: RestoreMarker): string {
  return `${JSON.stringify(RestoreMarkerSchema.parse(marker), null, 2)}\n`;
}

function verifyDatabaseCopy(
  path: string,
  marker: RestoreMarker,
  request: RestoreProjectBackupRequest,
): OwnedFileIdentity {
  let database: DatabaseSync | undefined;
  try {
    const before = digestOwnedRegularFile(path);
    if (
      before.byteSize !== marker.candidate.byteSize ||
      before.checksum !== marker.candidate.checksum
    ) {
      recoveryRequired();
    }
    database = request.databases.openReadOnly(path);
    configureReadOnlyConnection(database);
    const verified = verifyProjectDatabaseReadOnly(database, request.manifest);
    if (
      verified.writeIntentCount !== 0 ||
      verified.storeRevision !== marker.candidate.storeRevision ||
      databaseVersion(database) !== marker.candidate.schemaVersion
    ) {
      recoveryRequired();
    }
    closeNoThrow(database);
    database = undefined;
    const after = digestOwnedRegularFile(path);
    if (
      after.checksum !== before.checksum ||
      after.byteSize !== before.byteSize ||
      after.device !== before.device ||
      after.inode !== before.inode
    ) {
      recoveryRequired();
    }
    return toOwnedIdentity(after);
  } catch (error) {
    if (error instanceof ProjectStoreError && error.code === 'store-recovery-required') {
      throw error;
    }
    recoveryRequired();
  } finally {
    closeNoThrow(database);
  }
}

const RESTORE_PHASES = ['staged', 'quarantined', 'promoted'] as const;

function publishMarkerContent(
  content: string,
  temporary: string,
  final: string,
  paths: RestorePaths,
  fileSystem: ProjectFileSystem,
): RestoreMarker {
  const temporaryKind = fileSystem.entryKind(temporary);
  const finalKind = fileSystem.entryKind(final);
  if (temporaryKind === 'missing' && finalKind === 'missing') {
    fileSystem.writeUtf8Exclusive(temporary, content);
  } else if (
    (temporaryKind !== 'missing' && temporaryKind !== 'file') ||
    (finalKind !== 'missing' && finalKind !== 'file')
  ) {
    recoveryRequired();
  }
  if (fileSystem.entryKind(temporary) === 'file') {
    const pending = fileSystem.readOwnedUtf8(temporary, MAX_RESTORE_MARKER_BYTES);
    if (pending.content !== content) recoveryRequired();
    fileSystem.syncOwnedFile(temporary, pending.identity);
  }
  fileSystem.publishOwnedFileExclusive(temporary, final);
  const published = fileSystem.readOwnedUtf8(final, MAX_RESTORE_MARKER_BYTES);
  if (published.content !== content) recoveryRequired();
  fileSystem.syncOwnedFile(final, published.identity);
  fileSystem.syncDirectory(paths.recoveryDirectory);
  return parseMarker(published.content);
}

function persistMarker(
  marker: RestoreMarker,
  paths: RestorePaths,
  fileSystem: ProjectFileSystem,
): void {
  const published = publishMarkerContent(
    markerJson(marker),
    paths.phaseTemporaries[marker.phase],
    paths.phaseMarkers[marker.phase],
    paths,
    fileSystem,
  );
  if (published.phase !== marker.phase) recoveryRequired();
}

function sameRestoreOperation(left: RestoreMarker, right: RestoreMarker): boolean {
  return markerJson({ ...left, phase: 'staged' }) === markerJson({ ...right, phase: 'staged' });
}

function recoverPublishedMarker(
  temporary: string,
  final: string,
  expectedPhase: RestoreMarker['phase'],
  paths: RestorePaths,
  fileSystem: ProjectFileSystem,
): RestoreMarker | undefined {
  const temporaryKind = fileSystem.entryKind(temporary);
  const finalKind = fileSystem.entryKind(final);
  if (temporaryKind === 'missing' && finalKind === 'missing') return undefined;
  if (
    (temporaryKind !== 'missing' && temporaryKind !== 'file') ||
    (finalKind !== 'missing' && finalKind !== 'file')
  ) {
    recoveryRequired();
  }
  fileSystem.publishOwnedFileExclusive(temporary, final);
  const published = fileSystem.readOwnedUtf8(final, MAX_RESTORE_MARKER_BYTES);
  fileSystem.syncOwnedFile(final, published.identity);
  fileSystem.syncDirectory(paths.recoveryDirectory);
  const marker = parseMarker(published.content);
  if (published.content !== markerJson(marker) || marker.phase !== expectedPhase) {
    recoveryRequired();
  }
  return marker;
}

function readMarker(request: RestoreProjectBackupRequest): RestoreMarker | undefined {
  const recoveryDirectory = join(request.hiddenDirectory, 'recovery');
  const recoveryKind = request.fileSystem.entryKind(recoveryDirectory);
  if (recoveryKind === 'missing') return undefined;
  if (recoveryKind !== 'directory') recoveryRequired();
  const provisionalPaths = pathsFor(request, '0'.repeat(32));
  const markers: RestoreMarker[] = [];
  for (const phase of RESTORE_PHASES) {
    const marker = recoverPublishedMarker(
      provisionalPaths.phaseTemporaries[phase],
      provisionalPaths.phaseMarkers[phase],
      phase,
      provisionalPaths,
      request.fileSystem,
    );
    if (marker !== undefined) markers.push(marker);
  }
  const completion = recoverPublishedMarker(
    provisionalPaths.completionTemporary,
    provisionalPaths.completionMarker,
    'promoted',
    provisionalPaths,
    request.fileSystem,
  );
  if (completion !== undefined) markers.push(completion);
  if (markers.length === 0) return undefined;
  const [first, ...rest] = markers;
  if (first === undefined || rest.some((marker) => !sameRestoreOperation(first, marker))) {
    recoveryRequired();
  }
  return markers.sort(
    (left, right) => RESTORE_PHASES.indexOf(right.phase) - RESTORE_PHASES.indexOf(left.phase),
  )[0];
}

export function hasPendingProjectBackupRestore(
  hiddenDirectory: string,
  fileSystem: ProjectFileSystem,
): boolean {
  const recoveryDirectory = join(hiddenDirectory, 'recovery');
  const recoveryKind = fileSystem.entryKind(recoveryDirectory);
  if (recoveryKind === 'missing') return false;
  if (recoveryKind !== 'directory') return true;
  const names = [
    ...RESTORE_PHASES.flatMap((phase) => [`active.${phase}.json`, `active.${phase}.tmp`]),
    'completed.json',
    'completed.tmp',
  ];
  return names.some((name) => fileSystem.entryKind(join(recoveryDirectory, name)) !== 'missing');
}

function verifyExactCandidate(
  marker: RestoreMarker,
  request: RestoreProjectBackupRequest,
): VerifiedBackupCandidate {
  const fileName = backupFinalFileName(marker.candidate.id, marker.candidate.checksum);
  const candidateRequest: InspectBackupCandidatesRequest = {
    backupDirectory: request.backupDirectory,
    databases: request.databases,
    fileSystem: request.fileSystem,
    manifest: request.manifest,
  };
  const inspection = inspectBackupCandidate(candidateRequest, fileName);
  if (inspection.status !== 'valid') recoveryRequired();
  const candidate = inspection.candidate;
  if (
    candidate.checksum !== marker.candidate.checksum ||
    candidate.summary.id !== marker.candidate.id ||
    candidate.summary.schemaVersion !== marker.candidate.schemaVersion ||
    candidate.summary.storeRevision !== marker.candidate.storeRevision ||
    candidate.summary.byteSize !== marker.candidate.byteSize
  ) {
    recoveryRequired();
  }
  return candidate;
}

function captureOriginal(
  request: RestoreProjectBackupRequest,
  member: RestoreMemberName,
): OriginalMember {
  const path = sourcePath(request, member);
  const observation = request.fileSystem.observeOwnedFile(path);
  if (observation.status === 'missing') return { status: 'missing' };
  if (observation.status !== 'owned') recoveryRequired();
  const digest = digestOwnedRegularFile(path, MAX_BACKUP_FILE_BYTES);
  if (!sameIdentity(digest, observation.identity)) recoveryRequired();
  return {
    status: 'present',
    identity: toOwnedIdentity(digest),
    checksum: digest.checksum,
  };
}

function validateRequestPaths(request: RestoreProjectBackupRequest): void {
  if (
    resolve(request.hiddenDirectory) !== request.hiddenDirectory ||
    resolve(request.databasePath) !== request.databasePath ||
    resolve(request.backupDirectory) !== request.backupDirectory ||
    dirname(request.databasePath) !== request.hiddenDirectory ||
    dirname(request.backupDirectory) !== request.hiddenDirectory
  ) {
    recoveryRequired();
  }
  if (
    request.fileSystem.entryKind(request.hiddenDirectory) !== 'directory' ||
    request.fileSystem.entryKind(request.backupDirectory) !== 'directory'
  ) {
    recoveryRequired();
  }
}

function startRestore(request: RestoreProjectBackupRequest): {
  readonly marker: RestoreMarker;
  readonly paths: RestorePaths;
} {
  const candidate = request.candidate;
  if (candidate === undefined) recoveryRequired();
  if (
    dirname(candidate.absolutePath) !== request.backupDirectory ||
    basename(candidate.absolutePath) !==
      backupFinalFileName(candidate.summary.id, candidate.checksum)
  ) {
    recoveryRequired();
  }
  const initialMarker = RestoreMarkerSchema.parse({
    format: RESTORE_MARKER_FORMAT,
    version: RESTORE_MARKER_VERSION,
    attemptId: ProjectRecoveryAttemptIdSchema.parse(request.createAttemptId()),
    projectId: request.manifest.project.id,
    candidate: {
      id: candidate.summary.id,
      checksum: candidate.checksum,
      schemaVersion: candidate.summary.schemaVersion,
      storeRevision: candidate.summary.storeRevision,
      byteSize: candidate.summary.byteSize,
    },
    stagedIdentity: toOwnedIdentity(candidate.identity),
    originals: {
      database: { status: 'missing' },
      wal: { status: 'missing' },
      shm: { status: 'missing' },
    },
    phase: 'staged',
  });
  const verifiedCandidate = verifyExactCandidate(initialMarker, request);
  if (
    verifiedCandidate.identity.device !== candidate.identity.device ||
    verifiedCandidate.identity.inode !== candidate.identity.inode
  ) {
    recoveryRequired();
  }
  const paths = pathsFor(request, initialMarker.attemptId);
  const recoveryKind = request.fileSystem.entryKind(paths.recoveryDirectory);
  if (recoveryKind === 'missing') {
    request.fileSystem.makeDirectoryExclusive(paths.recoveryDirectory);
    request.fileSystem.syncDirectory(request.hiddenDirectory);
  } else if (recoveryKind !== 'directory') {
    recoveryRequired();
  }
  if (
    request.fileSystem.entryKind(paths.attemptDirectory) !== 'missing' ||
    [
      ...Object.values(paths.phaseMarkers),
      ...Object.values(paths.phaseTemporaries),
      paths.completionMarker,
      paths.completionTemporary,
    ].some((path) => request.fileSystem.entryKind(path) !== 'missing')
  ) {
    recoveryRequired();
  }
  request.fileSystem.makeDirectoryExclusive(paths.attemptDirectory);
  request.fileSystem.syncDirectory(paths.recoveryDirectory);
  request.fileSystem.makeDirectoryExclusive(paths.quarantineDirectory);
  request.fileSystem.syncDirectory(paths.attemptDirectory);
  const stagedIdentity = request.fileSystem.copyOwnedFileExclusive(
    verifiedCandidate.absolutePath,
    paths.stagedDatabase,
    verifiedCandidate.identity,
    MAX_BACKUP_FILE_BYTES,
  );
  request.fileSystem.syncOwnedFile(paths.stagedDatabase, stagedIdentity);
  request.fileSystem.syncDirectory(paths.attemptDirectory);
  const stagedVerified = verifyDatabaseCopy(paths.stagedDatabase, initialMarker, request);
  if (!sameIdentity(stagedVerified, stagedIdentity)) recoveryRequired();
  request.completedPhase?.('staged-copy-verified');

  const marker = RestoreMarkerSchema.parse({
    ...initialMarker,
    stagedIdentity: stagedVerified,
    originals: {
      database: captureOriginal(request, 'database'),
      wal: captureOriginal(request, 'wal'),
      shm: captureOriginal(request, 'shm'),
    },
  });
  persistMarker(marker, paths, request.fileSystem);
  request.completedPhase?.('marker-staged');
  return { marker, paths };
}

function ensureRestoreDirectories(paths: RestorePaths, fileSystem: ProjectFileSystem): void {
  for (const path of [paths.recoveryDirectory, paths.attemptDirectory, paths.quarantineDirectory]) {
    if (fileSystem.entryKind(path) !== 'directory') recoveryRequired();
  }
}

function quarantineMember(
  marker: RestoreMarker,
  paths: RestorePaths,
  request: RestoreProjectBackupRequest,
  member: RestoreMemberName,
): void {
  const expected = marker.originals[member];
  const source = sourcePath(request, member);
  const target = paths.quarantined[member];
  if (expected.status === 'missing') {
    if (
      request.fileSystem.observeOwnedFile(source).status !== 'missing' ||
      request.fileSystem.observeOwnedFile(target).status !== 'missing'
    ) {
      recoveryRequired();
    }
    return;
  }
  const moved = request.fileSystem.moveOwnedFileExclusive(source, target, expected.identity);
  if (!sameIdentity(moved, expected.identity)) recoveryRequired();
  const sourceAfter = request.fileSystem.observeOwnedFile(source);
  const targetAfter = request.fileSystem.observeOwnedFile(target);
  if (
    sourceAfter.status !== 'missing' ||
    targetAfter.status !== 'owned' ||
    !sameIdentity(targetAfter.identity, expected.identity)
  ) {
    recoveryRequired();
  }
  const quarantined = digestOwnedRegularFile(target, MAX_BACKUP_FILE_BYTES);
  if (quarantined.checksum !== expected.checksum || !sameIdentity(quarantined, expected.identity)) {
    recoveryRequired();
  }
  request.fileSystem.syncDirectory(request.hiddenDirectory);
  request.fileSystem.syncDirectory(paths.quarantineDirectory);
}

function quarantineOriginals(
  marker: RestoreMarker,
  paths: RestorePaths,
  request: RestoreProjectBackupRequest,
): RestoreMarker {
  const phases: readonly [RestoreMemberName, ProjectBackupRestorePhase][] = [
    ['database', 'database-quarantined'],
    ['wal', 'wal-quarantined'],
    ['shm', 'shm-quarantined'],
  ];
  for (const [member, phase] of phases) {
    quarantineMember(marker, paths, request, member);
    request.completedPhase?.(phase);
  }
  if (marker.phase !== 'staged') return marker;
  const quarantined = RestoreMarkerSchema.parse({ ...marker, phase: 'quarantined' });
  persistMarker(quarantined, paths, request.fileSystem);
  request.completedPhase?.('marker-quarantined');
  return quarantined;
}

function validateQuarantineEvidence(
  marker: RestoreMarker,
  paths: RestorePaths,
  request: RestoreProjectBackupRequest,
): void {
  for (const member of ['database', 'wal', 'shm'] as const) {
    const expected = marker.originals[member];
    const target = request.fileSystem.observeOwnedFile(paths.quarantined[member]);
    if (expected.status === 'present') {
      if (target.status !== 'owned' || !sameIdentity(target.identity, expected.identity)) {
        recoveryRequired();
      }
      const digest = digestOwnedRegularFile(paths.quarantined[member], MAX_BACKUP_FILE_BYTES);
      if (digest.checksum !== expected.checksum || !sameIdentity(digest, expected.identity)) {
        recoveryRequired();
      }
    } else if (target.status !== 'missing') {
      recoveryRequired();
    }
    if (
      member !== 'database' &&
      request.fileSystem.observeOwnedFile(sourcePath(request, member)).status !== 'missing'
    ) {
      recoveryRequired();
    }
  }
  if (marker.phase === 'promoted') {
    const staged = request.fileSystem.observeOwnedFile(paths.stagedDatabase);
    const primary = request.fileSystem.observeOwnedFile(request.databasePath);
    if (
      staged.status !== 'missing' ||
      primary.status !== 'owned' ||
      !sameIdentity(primary.identity, marker.stagedIdentity)
    ) {
      recoveryRequired();
    }
  }
}

function installReplacement(
  marker: RestoreMarker,
  paths: RestorePaths,
  request: RestoreProjectBackupRequest,
): RestoreMarker {
  const staged = request.fileSystem.observeOwnedFile(paths.stagedDatabase);
  if (staged.status === 'owned') {
    const verifiedStage = verifyDatabaseCopy(paths.stagedDatabase, marker, request);
    if (!sameIdentity(staged.identity, verifiedStage)) recoveryRequired();
  }
  const installed = request.fileSystem.moveOwnedFileExclusive(
    paths.stagedDatabase,
    request.databasePath,
    marker.stagedIdentity,
  );
  if (!sameIdentity(installed, marker.stagedIdentity)) recoveryRequired();
  request.fileSystem.syncOwnedFile(request.databasePath, marker.stagedIdentity);
  request.fileSystem.syncDirectory(paths.attemptDirectory);
  request.fileSystem.syncDirectory(request.hiddenDirectory);
  request.completedPhase?.('replacement-installed');
  verifyDatabaseCopy(request.databasePath, marker, request);
  request.completedPhase?.('replacement-verified');
  if (marker.phase === 'promoted') return marker;
  const promoted = RestoreMarkerSchema.parse({ ...marker, phase: 'promoted' });
  persistMarker(promoted, paths, request.fileSystem);
  request.completedPhase?.('marker-promoted');
  return promoted;
}

function clearMarker(
  marker: RestoreMarker,
  paths: RestorePaths,
  request: RestoreProjectBackupRequest,
): void {
  verifyDatabaseCopy(request.databasePath, marker, request);
  request.fileSystem.syncOwnedFile(request.databasePath, marker.stagedIdentity);
  request.fileSystem.syncDirectory(paths.attemptDirectory);
  request.fileSystem.syncDirectory(request.hiddenDirectory);
  const completed = publishMarkerContent(
    markerJson(marker),
    paths.completionTemporary,
    paths.completionMarker,
    paths,
    request.fileSystem,
  );
  if (!sameRestoreOperation(completed, marker) || completed.phase !== 'promoted') {
    recoveryRequired();
  }
  for (const phase of RESTORE_PHASES) {
    const path = paths.phaseMarkers[phase];
    const observation = request.fileSystem.observeOwnedFile(path);
    if (observation.status === 'missing') continue;
    if (observation.status !== 'owned') recoveryRequired();
    const persisted = parseMarker(
      request.fileSystem.readOwnedUtf8(path, MAX_RESTORE_MARKER_BYTES).content,
    );
    if (persisted.phase !== phase || !sameRestoreOperation(persisted, marker)) {
      recoveryRequired();
    }
    request.fileSystem.unlinkOwnedFile(path, observation.identity);
    request.fileSystem.syncDirectory(paths.recoveryDirectory);
  }
  const completion = request.fileSystem.readOwnedUtf8(
    paths.completionMarker,
    MAX_RESTORE_MARKER_BYTES,
  );
  if (!sameRestoreOperation(parseMarker(completion.content), marker)) recoveryRequired();
  request.fileSystem.unlinkOwnedFile(paths.completionMarker, completion.identity);
  request.fileSystem.syncDirectory(paths.recoveryDirectory);
  request.completedPhase?.('marker-removed');
}

export function restoreProjectBackup(
  request: RestoreProjectBackupRequest,
): ProjectBackupRestoreResult {
  try {
    validateRequestPaths(request);
    let marker = readMarker(request);
    let paths: RestorePaths;
    if (marker === undefined) {
      ({ marker, paths } = startRestore(request));
    } else {
      if (marker.projectId !== request.manifest.project.id) recoveryRequired();
      paths = pathsFor(request, marker.attemptId);
      ensureRestoreDirectories(paths, request.fileSystem);
      if (marker.phase === 'staged') {
        const staged = request.fileSystem.observeOwnedFile(paths.stagedDatabase);
        if (staged.status !== 'owned' || !sameIdentity(staged.identity, marker.stagedIdentity)) {
          recoveryRequired();
        }
        verifyDatabaseCopy(paths.stagedDatabase, marker, request);
      }
    }
    if (marker.phase === 'staged') marker = quarantineOriginals(marker, paths, request);
    else validateQuarantineEvidence(marker, paths, request);
    if (marker.phase === 'quarantined') marker = installReplacement(marker, paths, request);
    if (marker.phase !== 'promoted') recoveryRequired();
    clearMarker(marker, paths, request);
    return {
      status: 'restored',
      attemptId: marker.attemptId,
      backup: {
        id: marker.candidate.id,
        schemaVersion: marker.candidate.schemaVersion,
        storeRevision: marker.candidate.storeRevision,
        byteSize: marker.candidate.byteSize,
      },
      primaryPreserved: marker.originals.database.status === 'present',
    };
  } catch (error) {
    if (error instanceof ProjectStoreError && error.code === 'store-recovery-required') {
      throw error;
    }
    recoveryRequired();
  }
}
