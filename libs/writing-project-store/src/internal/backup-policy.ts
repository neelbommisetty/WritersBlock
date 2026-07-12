export const MAX_DISCOVERED_BACKUP_FILES = 256;
export const MAX_BACKUP_FILE_BYTES = 1024 * 1024 * 1024;
export const MAX_RETAINED_BACKUPS = 3;
export const TARGET_RETAINED_BACKUP_BYTES = 512 * 1024 * 1024;

const BACKUP_FILE_PATTERN = /^backup-([0-9a-f]{32})-([0-9a-f]{64})\.sqlite3$/;
const BACKUP_TEMP_PATTERN = /^backup-([0-9a-f]{32})\.tmp\.sqlite3$/;

export interface ParsedBackupFileName {
  readonly id: string;
  readonly checksum: `sha256:${string}`;
  readonly fileName: string;
}

export interface BackupRetentionEntry {
  readonly id: string;
  readonly sequence: number;
  readonly byteSize: number;
}

export interface BackupRetentionPlan<T extends BackupRetentionEntry> {
  readonly keep: readonly T[];
  readonly prune: readonly T[];
}

export function backupTemporaryFileName(id: string): string {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('backup-id-invalid');
  return `backup-${id}.tmp.sqlite3`;
}

export function backupOperationDirectoryName(id: string): string {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('backup-id-invalid');
  return `.backup-${id}.work`;
}

export function backupFinalFileName(id: string, checksum: string): string {
  if (!/^[0-9a-f]{32}$/.test(id) || !/^sha256:[0-9a-f]{64}$/.test(checksum)) {
    throw new Error('backup-name-invalid');
  }
  return `backup-${id}-${checksum.slice(7)}.sqlite3`;
}

export function parseBackupFinalFileName(fileName: string): ParsedBackupFileName | undefined {
  const match = BACKUP_FILE_PATTERN.exec(fileName);
  if (match === null) return undefined;
  const [, id, checksum] = match;
  if (id === undefined || checksum === undefined) return undefined;
  return { id, checksum: `sha256:${checksum}`, fileName };
}

export function isBackupTemporaryFileName(fileName: string): boolean {
  return BACKUP_TEMP_PATTERN.test(fileName);
}

export function planBackupRetention<T extends BackupRetentionEntry>(
  entries: readonly T[],
): BackupRetentionPlan<T> {
  entries.forEach((entry) => {
    if (!Number.isSafeInteger(entry.byteSize) || entry.byteSize < 0) {
      throw new Error('backup-size-invalid');
    }
  });
  const newestFirst = [...entries].sort((left, right) => {
    const bySequence = right.sequence - left.sequence;
    return bySequence === 0 ? right.id.localeCompare(left.id) : bySequence;
  });
  const keep: T[] = [];
  const prune: T[] = [];
  let retainedBytes = 0;
  for (const entry of newestFirst) {
    const alwaysKeepNewest = keep.length === 0;
    const withinCount = keep.length < MAX_RETAINED_BACKUPS;
    const withinBytes = retainedBytes + entry.byteSize <= TARGET_RETAINED_BACKUP_BYTES;
    if (alwaysKeepNewest || (withinCount && withinBytes)) {
      keep.push(entry);
      retainedBytes += entry.byteSize;
    } else {
      prune.push(entry);
    }
  }
  return { keep, prune };
}
