import { randomUUID } from 'node:crypto';

import { createProjectId } from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  ConfirmImportRequestSchema,
  CreateProjectRequestSchema,
  DirectorySelectionResultSchema,
  OnboardingErrorSchema,
  ImportPreviewResultSchema,
  OpenProjectRequestSchema,
  ProjectOperationResultSchema,
  SelectDirectoryRequestSchema,
  DestinationDirectoryNameSchema,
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
        SelectDirectoryRequestSchema,
        { protocolVersion: 1, purpose: 'import-destination', requestId },
      ],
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
        {
          ok: true,
          requestId,
          value: { displayName: 'Northbound', grantId: directoryGrantId },
        },
      ],
      [ProjectOperationResultSchema, { ok: true, requestId, value: project }],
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
      issues: [{ code: 'unsupported-file', sourceLabels: ['notes.pages'] }],
      previewId,
      source: { displayName: 'Draft', grantId: directoryGrantId },
    } as const;

    expect(ImportPreviewResultSchema.parse({ ok: true, requestId, value: preview })).toEqual({
      ok: true,
      requestId,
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
        destinationName: 'Imported draft',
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
        destinationName: 'Imported draft',
        previewId,
        projectDescription: null,
        projectName: 'Draft',
        protocolVersion: 1,
        requestId,
      }).success,
    ).toBe(false);

    expect(
      ImportPreviewResultSchema.safeParse({
        ok: true,
        requestId,
        value: {
          ...preview,
          issues: [{ code: 'file-inaccessible', sourceLabels: ['/Users/writer/private/draft.md'] }],
        },
      }).success,
    ).toBe(false);
  });

  it('keeps import destination child names to one safe portable component', () => {
    expect(DestinationDirectoryNameSchema.parse('Imported Draft')).toBe('Imported Draft');
    for (const value of [
      '../Draft',
      'Draft/Chapter',
      'Draft\\Chapter',
      '.',
      '..',
      '.writersblock',
      'CON',
      'Draft.',
      'Draft: Final',
    ]) {
      expect(DestinationDirectoryNameSchema.safeParse(value).success).toBe(false);
    }
  });

  it('requires correlation except when sender authorization precedes request parsing', () => {
    expect(
      OnboardingErrorSchema.safeParse({
        code: 'IMPORT_CANCELLED',
        recoveryAction: 'retry',
        requestId,
      }).success,
    ).toBe(true);
    expect(
      OnboardingErrorSchema.safeParse({
        code: 'PROJECT_INVALID',
        recoveryAction: 'choose-another-folder',
      }).success,
    ).toBe(false);
    expect(
      OnboardingErrorSchema.safeParse({
        code: 'UNAUTHORIZED_SENDER',
        recoveryAction: 'retry',
      }).success,
    ).toBe(true);
    expect(
      OnboardingErrorSchema.safeParse({
        code: 'UNAUTHORIZED_SENDER',
        path: '/private/project',
        recoveryAction: 'retry',
      }).success,
    ).toBe(false);
  });
});
