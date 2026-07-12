import { describe, expect, it } from 'vitest';

import {
  backupFinalFileName,
  backupTemporaryFileName,
  isBackupTemporaryFileName,
  parseBackupFinalFileName,
  planBackupRetention,
  TARGET_RETAINED_BACKUP_BYTES,
} from '../src/internal/backup-policy.js';

describe('backup file and retention policy', () => {
  it('accepts only exact opaque temporary and checksum-bearing final names', () => {
    const id = 'a'.repeat(32);
    const checksum = `sha256:${'b'.repeat(64)}`;
    expect(backupTemporaryFileName(id)).toBe(`backup-${id}.tmp.sqlite3`);
    expect(isBackupTemporaryFileName(`backup-${id}.tmp.sqlite3`)).toBe(true);
    const final = backupFinalFileName(id, checksum);
    expect(parseBackupFinalFileName(final)).toEqual({ id, checksum, fileName: final });
    expect(parseBackupFinalFileName(`nested/${final}`)).toBeUndefined();
    expect(parseBackupFinalFileName(final.toUpperCase())).toBeUndefined();
    expect(parseBackupFinalFileName(`backup-${id}-${'b'.repeat(63)}.sqlite3`)).toBeUndefined();
  });

  it('keeps the newest three only while under the byte target', () => {
    const entries = [1, 2, 3, 4].map((ordinal) => ({
      id: `${ordinal}`,
      sequence: ordinal,
      byteSize: 10,
    }));
    expect(planBackupRetention(entries)).toEqual({
      keep: [entries[3], entries[2], entries[1]],
      prune: [entries[0]],
    });
  });

  it('always keeps the newest even when it exceeds the byte target', () => {
    const newest = {
      id: 'newest',
      sequence: 2,
      byteSize: TARGET_RETAINED_BACKUP_BYTES + 1,
    };
    const older = {
      id: 'older',
      sequence: 1,
      byteSize: 1,
    };
    expect(planBackupRetention([older, newest])).toEqual({
      keep: [newest],
      prune: [older],
    });
  });
});
