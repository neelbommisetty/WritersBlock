import { TimestampSchema } from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import { ProjectBackupIdSchema, ProjectBackupSummarySchema } from '../src/contracts.js';

describe('project backup contracts', () => {
  it('accepts only opaque lowercase 128-bit backup identifiers', () => {
    expect(ProjectBackupIdSchema.parse('0123456789abcdef0123456789abcdef')).toBe(
      '0123456789abcdef0123456789abcdef',
    );
    for (const invalid of [
      '0123456789abcdef0123456789abcde',
      '0123456789abcdef0123456789abcdef0',
      '0123456789ABCDEF0123456789ABCDEF',
      'g123456789abcdef0123456789abcdef',
    ]) {
      expect(ProjectBackupIdSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('exposes verified metadata without a path or checksum', () => {
    const timestamp = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
    const summary = ProjectBackupSummarySchema.parse({
      id: '0123456789abcdef0123456789abcdef',
      schemaVersion: 3,
      storeRevision: 12,
      byteSize: 8192,
      createdAt: timestamp,
      verifiedAt: timestamp,
    });
    expect(summary).not.toHaveProperty('path');
    expect(summary).not.toHaveProperty('sha256');
    expect(summary).not.toHaveProperty('projectId');
    expect(
      ProjectBackupSummarySchema.safeParse({ ...summary, sha256: 'a'.repeat(64) }).success,
    ).toBe(false);
  });
});
