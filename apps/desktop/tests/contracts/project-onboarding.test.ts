import { randomUUID } from 'node:crypto';

import { createProjectId } from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  ConfirmImportRequestSchema,
  CreateProjectRequestSchema,
  DirectorySelectionResultSchema,
  ImportPreviewResultSchema,
  OpenProjectRequestSchema,
  ProjectOperationResultSchema,
  SelectDirectoryRequestSchema,
} from '../../src/contracts/project-onboarding.js';

const requestId = randomUUID();
const directoryGrantId = randomUUID();

describe('project onboarding contracts', () => {
  it('round-trips bounded create, open, selection, and project results', () => {
    const project = {
      artifactCount: 2,
      description: null,
      id: createProjectId(),
      missingArtifactCount: 0,
      name: 'Northbound',
      reconciliationStatus: 'clean',
      startupStatus: 'normal',
      updatedAt: '2026-07-12T05:00:00.000Z',
    };
    const values = [
      [SelectDirectoryRequestSchema, { protocolVersion: 1, purpose: 'create', requestId }],
      [
        CreateProjectRequestSchema,
        {
          description: null,
          directoryGrantId,
          name: 'Northbound',
          protocolVersion: 1,
          requestId,
        },
      ],
      [OpenProjectRequestSchema, { directoryGrantId, protocolVersion: 1, requestId }],
      [
        DirectorySelectionResultSchema,
        { ok: true, value: { displayName: 'Northbound', grantId: directoryGrantId } },
      ],
      [ProjectOperationResultSchema, { ok: true, value: project }],
    ] as const;

    for (const [schema, value] of values) {
      expect(schema.parse(JSON.parse(JSON.stringify(value)))).toEqual(value);
    }
  });

  it('rejects unknown fields, paths in place of grants, and oversized inputs', () => {
    expect(
      CreateProjectRequestSchema.safeParse({
        description: null,
        directoryGrantId: '/Users/writer/novel',
        name: 'Novel',
        protocolVersion: 1,
        requestId,
      }).success,
    ).toBe(false);
    expect(
      OpenProjectRequestSchema.safeParse({
        directoryGrantId,
        protocolVersion: 1,
        requestId,
        secret: 'not allowed',
      }).success,
    ).toBe(false);
    expect(
      CreateProjectRequestSchema.safeParse({
        description: 'x'.repeat(4_001),
        directoryGrantId,
        name: 'Novel',
        protocolVersion: 1,
        requestId,
      }).success,
    ).toBe(false);
    expect(
      ProjectOperationResultSchema.safeParse({
        error: {
          code: 'PROJECT_INVALID',
          message: '/Users/writer/private/draft.md',
          recoveryAction: 'choose-another-folder',
          requestId,
        },
        ok: false,
      }).success,
    ).toBe(false);
    expect(
      DirectorySelectionResultSchema.safeParse({
        ok: true,
        value: { displayName: '/Users/writer/private', grantId: directoryGrantId },
      }).success,
    ).toBe(false);
  });

  it('bounds import previews and validates corrected portable Markdown paths', () => {
    const previewId = randomUUID();
    const itemId = randomUUID();
    const preview = {
      counts: { included: 1, issues: 1, supported: 1 },
      items: [
        {
          artifactType: 'manuscript',
          id: itemId,
          included: true,
          order: 0,
          sourceKind: 'plain-text',
          sourceLabel: 'chapter-one.txt',
          targetRelativePath: 'chapters/chapter-one.md',
          title: 'Chapter one',
          uncertainties: ['plain-text-conversion'],
        },
      ],
      previewId,
      source: { displayName: 'Draft', grantId: directoryGrantId },
    } as const;

    expect(ImportPreviewResultSchema.parse({ ok: true, value: preview })).toEqual({
      ok: true,
      value: preview,
    });
    expect(
      ImportPreviewResultSchema.safeParse({
        ok: true,
        value: {
          ...preview,
          items: [{ ...preview.items[0], sourceLabel: '/Users/writer/private.md' }],
        },
      }).success,
    ).toBe(false);
    expect(
      ConfirmImportRequestSchema.safeParse({
        corrections: [
          {
            artifactType: 'manuscript',
            id: itemId,
            included: true,
            order: 0,
            targetRelativePath: '../outside.md',
            title: 'Chapter one',
          },
        ],
        destinationGrantId: directoryGrantId,
        previewId,
        projectDescription: null,
        projectName: 'Draft',
        protocolVersion: 1,
        requestId,
      }).success,
    ).toBe(false);
    expect(
      ConfirmImportRequestSchema.safeParse({
        corrections: [
          {
            artifactType: 'manuscript',
            id: itemId,
            included: true,
            order: 0,
            targetRelativePath: '.writersblock/private.md',
            title: 'Chapter one',
          },
        ],
        destinationGrantId: directoryGrantId,
        previewId,
        projectDescription: null,
        projectName: 'Draft',
        protocolVersion: 1,
        requestId,
      }).success,
    ).toBe(false);
  });
});
