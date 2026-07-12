import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
  ImportPreviewSchema,
  ProjectSummarySchema,
} from '../../src/contracts/project-onboarding.js';
import { OnboardingScreen } from '../../src/renderer/onboarding/onboarding-screen.js';
import type { OnboardingController, OnboardingState } from '../../src/renderer/state/index.js';
import { INITIAL_ONBOARDING_STATE } from '../../src/renderer/state/index.js';

const controller: OnboardingController = {
  beginImport: vi.fn(),
  cancelImport: vi.fn(),
  confirmImport: vi.fn(),
  createProject: vi.fn(),
  dismissFailure: vi.fn(),
  dismissFlow: vi.fn(),
  moveImportItem: vi.fn(),
  openProject: vi.fn(),
  selectCreateDirectory: vi.fn(),
  selectImportDestination: vi.fn(),
  start: vi.fn(() => vi.fn()),
  updateImportItem: vi.fn(),
};

const preview = ImportPreviewSchema.parse({
  counts: { included: 2, issues: 1, supported: 2 },
  items: [
    {
      artifactType: 'manuscript',
      id: '11111111-1111-4111-8111-111111111111',
      included: true,
      order: 0,
      sourceKind: 'markdown',
      sourceLabel: 'Chapter 01.md',
      targetRelativePath: 'manuscript/chapter-01.md',
      title: 'Chapter 01',
      uncertainties: [],
    },
    {
      artifactType: 'other',
      id: '22222222-2222-4222-8222-222222222222',
      included: true,
      order: 1,
      sourceKind: 'plain-text',
      sourceLabel: 'Harbor notes.txt',
      targetRelativePath: 'notes/harbor-notes.md',
      title: 'Harbor notes',
      uncertainties: ['ambiguous-type', 'plain-text-conversion'],
    },
  ],
  issues: [{ code: 'unsupported-file', sourceLabels: ['cover.jpg'] }],
  previewId: '33333333-3333-4333-8333-333333333333',
  source: {
    displayName: 'Salt Harbor Draft',
    grantId: '44444444-4444-4444-8444-444444444444',
  },
});

function render(state: OnboardingState): string {
  return renderToStaticMarkup(<OnboardingScreen controller={controller} state={state} />);
}

describe('writer-facing onboarding screen', () => {
  it('offers the three honest no-project paths with local-first copy', () => {
    const markup = render(INITIAL_ONBOARDING_STATE);

    for (const action of ['Create a project', 'Open a project', 'Import writing']) {
      expect(markup).toContain(action);
    }
    expect(markup).toContain('Imports never rewrite the source folder.');
    expect(markup).toContain('aria-label="Project onboarding choices"');
  });

  it('renders an editable, labeled import review with uncertainty and destination controls', () => {
    const corrections = preview.items.map(
      ({ artifactType, id, included, order, targetRelativePath, title }) => ({
        artifactType,
        id,
        included,
        order,
        targetRelativePath,
        title,
      }),
    );
    const markup = render({
      ...INITIAL_ONBOARDING_STATE,
      flow: { corrections, destination: null, kind: 'import-review', preview },
    });

    expect(markup).toContain('Shape the copy before it becomes a project.');
    expect(markup).toContain('aria-label="Include Chapter 01.md"');
    expect(markup).toContain('Artifact role');
    expect(markup).toContain('Project target');
    expect(markup).toContain('Role needs review');
    expect(markup).toContain('Will be converted to Markdown');
    expect(markup).toContain('Choose destination');
    expect(markup).toContain('Some files are not Markdown or plain text.');
  });

  it('shows only bounded recovery copy and a fresh action', () => {
    const markup = render({
      ...INITIAL_ONBOARDING_STATE,
      failure: { code: 'SOURCE_INVALID', recoveryAction: 'review-files' },
      flow: { kind: 'import-source', source: null },
    });

    expect(markup).toContain('The import preview expired or changed. Start a fresh preview.');
    expect(markup).toContain('Choose files again');
    expect(markup).not.toContain('/Users/');
    expect(markup).not.toContain('stack');
  });

  it('transitions to a real project summary without inventing an artifact', () => {
    const project = ProjectSummarySchema.parse({
      artifactCount: 12,
      description: 'A coastal mystery in revision.',
      id: 'project_018f0000-0000-7000-8000-000000000002',
      missingArtifactCount: 0,
      name: 'Salt Harbor',
      reconciliationStatus: 'clean',
      startupStatus: 'normal',
      updatedAt: '2026-07-12T17:00:00.000Z',
    });
    const markup = render({ ...INITIAL_ONBOARDING_STATE, activeProject: project });

    expect(markup).toContain('Project open');
    expect(markup).toContain('Salt Harbor');
    expect(markup).toContain('<dd>12</dd>');
    expect(markup).toContain('Open Work to edit and save the active manuscript.');
    expect(markup).not.toContain('Chapter 1');
  });
});
