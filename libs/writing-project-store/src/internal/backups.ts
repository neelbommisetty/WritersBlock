import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { TimestampSchema } from '@writers-block/writing-project-domain';

import {
  ProjectBackupIdSchema,
  ProjectBackupSummarySchema,
  type ProjectBackupSummary,
} from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import { CURRENT_DATABASE_VERSION, type ProjectManifest } from '../manifest.js';
import { digestOwnedRegularFile } from './backup-files.js';
import {
  backupFinalFileName,
  backupOperationDirectoryName,
  backupTemporaryFileName,
  MAX_BACKUP_FILE_BYTES,
  MAX_DISCOVERED_BACKUP_FILES,
  parseBackupFinalFileName,
  planBackupRetention,
} from './backup-policy.js';
import { configureReadOnlyConnection } from './database-connections.js';
import { classifySqliteFailure, verifyProjectDatabaseReadOnly } from './database-verification.js';
import type {
  ProjectBackupDependencies,
  ProjectDatabaseFactory,
  ProjectFileSystem,
} from './ports.js';
import { readStoreRevision } from './store-metadata.js';

interface BackupInventoryRow {
  readonly id: string;
  readonly project_id: string;
  readonly backup_sequence: number;
  readonly schema_version: number;
  readonly store_revision: number;
  readonly byte_size: number;
  readonly sha256: string;
  readonly created_at: string;
  readonly verified_at: string;
}

export interface CreateProjectBackupRequest {
  readonly database: DatabaseSync;
  readonly databases: ProjectDatabaseFactory;
  readonly fileSystem: ProjectFileSystem;
  readonly manifest: ProjectManifest;
  readonly backupDirectory: string;
  readonly dependencies: ProjectBackupDependencies;
}

function closeNoThrow(database: DatabaseSync | undefined): void {
  try {
    database?.close();
  } catch {
    // Preserve the bounded backup outcome.
  }
}

function mapBackupError(error: unknown): never {
  if (error instanceof ProjectStoreError) throw error;
  const classification = classifySqliteFailure(error);
  if (classification === 'locked') throw new ProjectStoreError('store-locked');
  if (classification === 'corrupt') throw new ProjectStoreError('store-corrupt');
  throw new ProjectStoreError('store-io-failed');
}

function databaseVersion(database: DatabaseSync): number {
  const value = database.prepare('PRAGMA user_version').get()?.user_version;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new ProjectStoreError('store-invalid');
  }
  return value;
}

function timestamp(value: unknown) {
  const parsed = TimestampSchema.safeParse(value);
  if (!parsed.success) throw new ProjectStoreError('store-invalid');
  return parsed.data;
}

function verifySnapshot(
  path: string,
  manifest: ProjectManifest,
  databases: ProjectDatabaseFactory,
): { readonly schemaVersion: number; readonly storeRevision: number } {
  let snapshot: DatabaseSync | undefined;
  try {
    snapshot = databases.openReadOnly(path);
    configureReadOnlyConnection(snapshot);
    const verified = verifyProjectDatabaseReadOnly(snapshot, manifest);
    return {
      schemaVersion: databaseVersion(snapshot),
      storeRevision: verified.storeRevision,
    };
  } finally {
    closeNoThrow(snapshot);
  }
}

function insertInventory(
  database: DatabaseSync,
  row: BackupInventoryRow,
  ignoreExisting = false,
): void {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = database
      .prepare(
        `${ignoreExisting ? 'INSERT OR IGNORE' : 'INSERT'} INTO backup_snapshots
          (id, project_id, backup_sequence, schema_version, store_revision, byte_size, sha256,
           created_at, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.project_id,
        row.backup_sequence,
        row.schema_version,
        row.store_revision,
        row.byte_size,
        row.sha256,
        row.created_at,
        row.verified_at,
      );
    if (!ignoreExisting && result.changes !== 1) throw new ProjectStoreError('store-invalid');
    database.exec('COMMIT');
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK');
    throw error;
  }
}

function nextBackupSequence(database: DatabaseSync, direction: 'newest' | 'orphan'): number {
  const aggregate = direction === 'newest' ? 'max' : 'min';
  const value = database
    .prepare(`SELECT ${aggregate}(backup_sequence) AS sequence FROM backup_snapshots`)
    .get()?.sequence;
  if (value !== null && (typeof value !== 'number' || !Number.isSafeInteger(value))) {
    throw new ProjectStoreError('store-invalid');
  }
  const base = typeof value === 'number' ? value : 0;
  const next = direction === 'newest' ? base + 1 : base - 1;
  if (!Number.isSafeInteger(next)) throw new ProjectStoreError('store-invalid');
  return next;
}

function adoptPromotedOrphans(request: CreateProjectBackupRequest): void {
  const listing = request.fileSystem.listDirectoryBounded(
    request.backupDirectory,
    MAX_DISCOVERED_BACKUP_FILES,
  );
  if (listing.overflow) {
    throw new ProjectStoreError('store-invalid');
  }
  const parsedFiles = listing.entries
    .map(parseBackupFinalFileName)
    .filter((entry) => entry !== undefined);
  const inventory = request.database.prepare('SELECT id, sha256 FROM backup_snapshots').all() as {
    readonly id: unknown;
    readonly sha256: unknown;
  }[];

  for (const parsed of parsedFiles) {
    const known = inventory.find((row) => row.id === parsed.id);
    if (known !== undefined) {
      if (known.sha256 !== parsed.checksum.slice(7)) {
        throw new ProjectStoreError('store-invalid');
      }
      continue;
    }
    const path = join(request.backupDirectory, parsed.fileName);
    if (request.fileSystem.entryKind(path) !== 'file') continue;
    let digest: ReturnType<typeof digestOwnedRegularFile>;
    let verified: ReturnType<typeof verifySnapshot>;
    try {
      digest = digestOwnedRegularFile(path);
      if (digest.checksum !== parsed.checksum) continue;
      verified = verifySnapshot(path, request.manifest, request.databases);
    } catch {
      continue;
    }
    const discoveredAt = timestamp(request.dependencies.now());
    insertInventory(
      request.database,
      {
        id: parsed.id,
        project_id: request.manifest.project.id,
        backup_sequence: nextBackupSequence(request.database, 'orphan'),
        schema_version: verified.schemaVersion,
        store_revision: verified.storeRevision,
        byte_size: digest.byteSize,
        sha256: digest.checksum.slice(7),
        created_at: discoveredAt,
        verified_at: discoveredAt,
      },
      true,
    );
  }
}

function pruneRetainedBackups(request: CreateProjectBackupRequest): void {
  const rows = request.database
    .prepare(
      `SELECT id, project_id, backup_sequence, schema_version, store_revision, byte_size, sha256,
              created_at, verified_at
       FROM backup_snapshots ORDER BY created_at DESC, id DESC`,
    )
    .all() as unknown as BackupInventoryRow[];
  const plan = planBackupRetention(
    rows.map((row) => ({ ...row, sequence: row.backup_sequence, byteSize: row.byte_size })),
  );
  for (const row of plan.prune) {
    const fileName = backupFinalFileName(row.id, `sha256:${row.sha256}`);
    const path = join(request.backupDirectory, fileName);
    const kind = request.fileSystem.entryKind(path);
    if (kind === 'file') {
      const digest = digestOwnedRegularFile(path);
      if (digest.byteSize !== row.byte_size || digest.checksum.slice(7) !== row.sha256) {
        throw new ProjectStoreError('store-invalid');
      }
      const confirmed = digestOwnedRegularFile(path);
      if (
        confirmed.checksum !== digest.checksum ||
        confirmed.device !== digest.device ||
        confirmed.inode !== digest.inode ||
        !request.fileSystem.removeOwnedFile(path, confirmed)
      ) {
        throw new ProjectStoreError('store-io-failed');
      }
      request.fileSystem.syncDirectory(request.backupDirectory);
    } else if (kind !== 'missing') {
      throw new ProjectStoreError('store-invalid');
    }
    request.database.prepare('DELETE FROM backup_snapshots WHERE id = ?').run(row.id);
  }
}

export function createProjectBackup(request: CreateProjectBackupRequest): ProjectBackupSummary {
  let temporaryPath: string | undefined;
  let operationDirectory: string | undefined;
  let operationDirectoryOwned = false;
  let temporaryReserved = false;
  let promoted = false;
  try {
    if (request.fileSystem.entryKind(request.backupDirectory) !== 'directory') {
      throw new ProjectStoreError('store-invalid');
    }
    adoptPromotedOrphans(request);
    const checkpoint = request.database.prepare('PRAGMA wal_checkpoint(FULL)').get();
    if (checkpoint?.busy !== 0) throw new ProjectStoreError('store-locked');
    request.dependencies.completedPhase?.('checkpoint-completed');

    const parsedId = ProjectBackupIdSchema.safeParse(request.dependencies.createBackupId());
    if (!parsedId.success) throw new ProjectStoreError('store-invalid');
    const id = parsedId.data;
    if (request.database.prepare('SELECT 1 FROM backup_snapshots WHERE id = ?').get(id)) {
      throw new ProjectStoreError('store-invalid');
    }
    const createdAt = timestamp(request.dependencies.now());
    const storeRevision = readStoreRevision(request.database);
    operationDirectory = join(request.backupDirectory, backupOperationDirectoryName(id));
    if (request.fileSystem.entryKind(operationDirectory) !== 'missing') {
      throw new ProjectStoreError('store-invalid');
    }
    request.fileSystem.makeDirectoryExclusive(operationDirectory);
    operationDirectoryOwned = true;
    const temporaryFileName = backupTemporaryFileName(id);
    temporaryPath = join(operationDirectory, temporaryFileName);
    if (request.fileSystem.entryKind(temporaryPath) !== 'missing') {
      throw new ProjectStoreError('store-invalid');
    }
    temporaryReserved = true;
    request.database.prepare('VACUUM INTO ?').run(temporaryPath);
    if (request.fileSystem.entryKind(temporaryPath) !== 'file') {
      throw new ProjectStoreError('store-io-failed');
    }
    request.dependencies.completedPhase?.('snapshot-created');
    request.fileSystem.syncFile(temporaryPath);
    request.dependencies.completedPhase?.('snapshot-synced');
    const digest = digestOwnedRegularFile(temporaryPath);
    if (digest.byteSize > MAX_BACKUP_FILE_BYTES) {
      throw new ProjectStoreError('store-invalid');
    }
    request.dependencies.completedPhase?.('snapshot-hashed');
    const verified = verifySnapshot(temporaryPath, request.manifest, request.databases);
    if (
      verified.schemaVersion !== CURRENT_DATABASE_VERSION ||
      verified.storeRevision !== storeRevision
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    const confirmedDigest = digestOwnedRegularFile(temporaryPath);
    if (
      confirmedDigest.checksum !== digest.checksum ||
      confirmedDigest.byteSize !== digest.byteSize ||
      confirmedDigest.device !== digest.device ||
      confirmedDigest.inode !== digest.inode
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    const verifiedAt = timestamp(request.dependencies.now());
    request.dependencies.completedPhase?.('snapshot-verified');

    const finalFileName = backupFinalFileName(id, digest.checksum);
    const finalPath = join(request.backupDirectory, finalFileName);
    if (request.fileSystem.entryKind(finalPath) !== 'missing') {
      throw new ProjectStoreError('store-invalid');
    }
    request.fileSystem.promoteFileExclusive(temporaryPath, finalPath, confirmedDigest);
    promoted = true;
    request.fileSystem.removeDirectory(operationDirectory);
    operationDirectoryOwned = false;
    request.dependencies.completedPhase?.('snapshot-promoted');
    request.fileSystem.syncDirectory(request.backupDirectory);
    request.dependencies.completedPhase?.('backup-directory-synced');

    insertInventory(request.database, {
      id,
      project_id: request.manifest.project.id,
      backup_sequence: nextBackupSequence(request.database, 'newest'),
      schema_version: verified.schemaVersion,
      store_revision: storeRevision,
      byte_size: digest.byteSize,
      sha256: digest.checksum.slice(7),
      created_at: createdAt,
      verified_at: verifiedAt,
    });
    request.dependencies.completedPhase?.('inventory-committed');
    pruneRetainedBackups(request);
    request.dependencies.completedPhase?.('retention-pruned');
    return ProjectBackupSummarySchema.parse({
      id,
      schemaVersion: verified.schemaVersion,
      storeRevision,
      byteSize: digest.byteSize,
      createdAt,
      verifiedAt,
    });
  } catch (error) {
    if (!promoted && temporaryReserved && temporaryPath !== undefined) {
      try {
        if (request.fileSystem.entryKind(temporaryPath) === 'file') {
          request.fileSystem.remove(temporaryPath);
          request.fileSystem.syncDirectory(request.backupDirectory);
        }
      } catch {
        // Preserve the original bounded failure and any remaining evidence.
      }
    }
    if (!promoted && operationDirectoryOwned && operationDirectory !== undefined) {
      try {
        if (request.fileSystem.entryKind(operationDirectory) === 'directory') {
          request.fileSystem.removeDirectory(operationDirectory);
        }
      } catch {
        // Preserve the original bounded failure and any remaining evidence.
      }
    }
    mapBackupError(error);
  }
}
