import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  ProjectBackupCandidateSummarySchema,
  type ProjectBackupCandidateSummary,
  type ProjectBackupSelectionResult,
} from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import type { ProjectManifest } from '../manifest.js';
import { digestOwnedRegularFile, type BackupFileDigest } from './backup-files.js';
import {
  MAX_BACKUP_FILE_BYTES,
  MAX_DISCOVERED_BACKUP_FILES,
  MAX_RETAINED_BACKUPS,
  parseBackupFinalFileName,
} from './backup-policy.js';
import { configureReadOnlyConnection } from './database-connections.js';
import { classifySqliteFailure, verifyProjectDatabaseReadOnly } from './database-verification.js';
import type { ProjectDatabaseFactory, ProjectFileSystem } from './ports.js';

const MAX_BACKUP_CANDIDATES = MAX_RETAINED_BACKUPS * 2 + 2;
const MAX_TOTAL_HASH_BYTES = MAX_BACKUP_FILE_BYTES * 2;

export interface VerifiedBackupCandidate {
  readonly summary: ProjectBackupCandidateSummary;
  readonly absolutePath: string;
  readonly checksum: `sha256:${string}`;
  readonly identity: BackupFileDigest;
}

export type BackupCandidateSelection =
  | { readonly status: 'selected'; readonly candidate: VerifiedBackupCandidate }
  | {
      readonly status: 'ambiguous';
      readonly candidates: readonly [
        VerifiedBackupCandidate,
        VerifiedBackupCandidate,
        ...VerifiedBackupCandidate[],
      ];
    }
  | { readonly status: 'invalid' | 'newer' | 'none' | 'unavailable' };

export interface InspectBackupCandidatesRequest {
  readonly backupDirectory: string;
  readonly databases: ProjectDatabaseFactory;
  readonly fileSystem: ProjectFileSystem;
  readonly manifest: ProjectManifest;
}

export type CandidateInspection =
  | { readonly status: 'valid'; readonly candidate: VerifiedBackupCandidate }
  | { readonly status: 'invalid' | 'newer' | 'unavailable' };

function closeNoThrow(database: DatabaseSync | undefined): void {
  try {
    database?.close();
  } catch {
    // Preserve the candidate classification.
  }
}

function readDatabaseVersion(database: DatabaseSync): number {
  const value = database.prepare('PRAGMA user_version').get()?.user_version;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new ProjectStoreError('store-invalid');
  }
  return value;
}

function sameDigest(left: BackupFileDigest, right: BackupFileDigest): boolean {
  return (
    left.checksum === right.checksum &&
    left.byteSize === right.byteSize &&
    left.device === right.device &&
    left.inode === right.inode &&
    left.modifiedTimeMs === right.modifiedTimeMs
  );
}

export function inspectBackupCandidate(
  request: InspectBackupCandidatesRequest,
  fileName: string,
): CandidateInspection {
  const parsed = parseBackupFinalFileName(fileName);
  if (parsed === undefined) return { status: 'invalid' };
  const absolutePath = join(request.backupDirectory, fileName);
  let kind: ReturnType<ProjectFileSystem['entryKind']>;
  try {
    kind = request.fileSystem.entryKind(absolutePath);
  } catch {
    return { status: 'unavailable' };
  }
  if (kind === 'missing') return { status: 'unavailable' };
  if (kind !== 'file') return { status: 'invalid' };

  let candidateDatabase: DatabaseSync | undefined;
  try {
    const before = digestOwnedRegularFile(absolutePath);
    if (before.checksum !== parsed.checksum) return { status: 'invalid' };
    candidateDatabase = request.databases.openReadOnly(absolutePath);
    configureReadOnlyConnection(candidateDatabase);
    const verified = verifyProjectDatabaseReadOnly(candidateDatabase, request.manifest);
    const schemaVersion = readDatabaseVersion(candidateDatabase);
    if (verified.writeIntentCount !== 0) return { status: 'invalid' };
    closeNoThrow(candidateDatabase);
    candidateDatabase = undefined;
    const after = digestOwnedRegularFile(absolutePath);
    if (!sameDigest(before, after) || after.checksum !== parsed.checksum) {
      return { status: 'unavailable' };
    }
    return {
      status: 'valid',
      candidate: {
        summary: ProjectBackupCandidateSummarySchema.parse({
          id: parsed.id,
          schemaVersion,
          storeRevision: verified.storeRevision,
          byteSize: after.byteSize,
        }),
        absolutePath,
        checksum: parsed.checksum,
        identity: after,
      },
    };
  } catch (error) {
    if (error instanceof ProjectStoreError) {
      if (error.code === 'store-version-newer') return { status: 'newer' };
      if (error.code === 'store-locked' || error.code === 'store-io-failed') {
        return { status: 'unavailable' };
      }
    }
    const classification = classifySqliteFailure(error);
    if (classification === 'io' || classification === 'locked') {
      return { status: 'unavailable' };
    }
    return { status: 'invalid' };
  } finally {
    closeNoThrow(candidateDatabase);
  }
}

export function inspectBackupCandidates(
  request: InspectBackupCandidatesRequest,
): BackupCandidateSelection {
  let directoryKind: ReturnType<ProjectFileSystem['entryKind']>;
  try {
    directoryKind = request.fileSystem.entryKind(request.backupDirectory);
  } catch {
    return { status: 'unavailable' };
  }
  if (directoryKind === 'missing') return { status: 'unavailable' };
  if (directoryKind !== 'directory') return { status: 'invalid' };
  let listing: { readonly entries: readonly string[]; readonly overflow: boolean };
  try {
    listing = request.fileSystem.listDirectoryBounded(
      request.backupDirectory,
      MAX_DISCOVERED_BACKUP_FILES,
    );
  } catch {
    return { status: 'unavailable' };
  }
  if (listing.overflow) return { status: 'invalid' };

  const strictNames = listing.entries.filter(
    (entry) => parseBackupFinalFileName(entry) !== undefined,
  );
  if (strictNames.length > MAX_BACKUP_CANDIDATES) return { status: 'invalid' };
  let reservedHashBytes = 0;
  const inspections: CandidateInspection[] = [];
  for (const entry of strictNames) {
    const path = join(request.backupDirectory, entry);
    let byteSize: number;
    try {
      const observedSize = request.fileSystem.ownedRegularFileSize(path);
      if (observedSize === undefined) {
        inspections.push({ status: 'invalid' });
        continue;
      }
      byteSize = observedSize;
    } catch {
      inspections.push({ status: 'unavailable' });
      continue;
    }
    const hashBytes = byteSize * 2;
    if (
      byteSize <= 0 ||
      byteSize > MAX_BACKUP_FILE_BYTES ||
      !Number.isSafeInteger(hashBytes) ||
      reservedHashBytes + hashBytes > MAX_TOTAL_HASH_BYTES
    ) {
      return { status: 'invalid' };
    }
    reservedHashBytes += hashBytes;
    inspections.push(inspectBackupCandidate(request, entry));
  }
  if (inspections.some((inspection) => inspection.status === 'unavailable')) {
    return { status: 'unavailable' };
  }
  if (inspections.some((inspection) => inspection.status === 'newer')) {
    return { status: 'newer' };
  }
  const valid = inspections
    .filter((inspection) => inspection.status === 'valid')
    .map((inspection) => inspection.candidate)
    .sort((left, right) => {
      const revision = right.summary.storeRevision - left.summary.storeRevision;
      return revision === 0 ? left.summary.id.localeCompare(right.summary.id) : revision;
    });
  if (valid.length === 0) {
    return { status: strictNames.length === 0 ? 'none' : 'invalid' };
  }
  const newestRevision = Math.max(...valid.map((candidate) => candidate.summary.storeRevision));
  const newest = valid.filter((candidate) => candidate.summary.storeRevision === newestRevision);
  const [selected, second, ...rest] = newest;
  if (selected === undefined) return { status: 'invalid' };
  if (second === undefined) return { status: 'selected', candidate: selected };
  return { status: 'ambiguous', candidates: [selected, second, ...rest] };
}

export function toPublicBackupSelection(
  selection: BackupCandidateSelection,
): ProjectBackupSelectionResult {
  if (selection.status === 'selected') {
    return { status: 'selected', backup: selection.candidate.summary };
  }
  if (selection.status === 'ambiguous') {
    return {
      status: 'ambiguous',
      backups: selection.candidates.map((candidate) => candidate.summary) as [
        ProjectBackupCandidateSummary,
        ProjectBackupCandidateSummary,
        ...ProjectBackupCandidateSummary[],
      ],
    };
  }
  if (selection.status === 'none') return { status: 'unavailable' };
  return { status: selection.status };
}
