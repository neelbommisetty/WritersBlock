import { describe, expect, it } from 'vitest';

import {
  ImportPreviewSchema,
  ProjectSummarySchema,
} from '../../../src/contracts/project-onboarding.js';
import {
  INITIAL_ONBOARDING_STATE,
  onboardingReducer,
} from '../../../src/renderer/state/onboarding-state.js';

const preview = ImportPreviewSchema.parse({
  counts: { included: 2, issues: 0, supported: 2 },
  items: [
    {
      artifactType: 'manuscript',
      id: '11111111-1111-4111-8111-111111111111',
      included: true,
      order: 0,
      sourceKind: 'markdown',
      sourceLabel: 'One.md',
      targetRelativePath: 'manuscript/one.md',
      title: 'One',
      uncertainties: [],
    },
    {
      artifactType: 'outline',
      id: '22222222-2222-4222-8222-222222222222',
      included: true,
      order: 1,
      sourceKind: 'markdown',
      sourceLabel: 'Outline.md',
      targetRelativePath: 'outline/outline.md',
      title: 'Outline',
      uncertainties: [],
    },
  ],
  issues: [],
  previewId: '33333333-3333-4333-8333-333333333333',
  source: {
    displayName: 'Draft',
    grantId: '44444444-4444-4444-8444-444444444444',
  },
});

describe('onboarding reducer', () => {
  it('builds editable corrections and keeps their order normalized', () => {
    const pending = onboardingReducer(INITIAL_ONBOARDING_STATE, {
      kind: 'preview-import',
      requestId: '55555555-5555-4555-8555-555555555555',
      token: 1,
      type: 'onboarding-operation-started',
    });
    const reviewed = onboardingReducer(pending, {
      preview,
      token: 1,
      type: 'onboarding-import-previewed',
    });
    const renamed = onboardingReducer(reviewed, {
      id: preview.items[0].id,
      patch: { title: 'Opening scene' },
      type: 'onboarding-import-item-updated',
    });
    const moved = onboardingReducer(renamed, {
      id: preview.items[1].id,
      toIndex: 0,
      type: 'onboarding-import-item-moved',
    });

    expect(moved.flow.kind).toBe('import-review');
    if (moved.flow.kind !== 'import-review') return;
    expect(moved.flow.corrections.map(({ order, title }) => [order, title])).toEqual([
      [0, 'Outline'],
      [1, 'Opening scene'],
    ]);
  });

  it('ignores stale completions and activates only the matching request', () => {
    const pending = onboardingReducer(INITIAL_ONBOARDING_STATE, {
      kind: 'open-project',
      requestId: '55555555-5555-4555-8555-555555555555',
      token: 2,
      type: 'onboarding-operation-started',
    });
    const project = ProjectSummarySchema.parse({
      artifactCount: 0,
      description: null,
      id: 'project_018f0000-0000-7000-8000-000000000001',
      missingArtifactCount: 0,
      name: 'Draft',
      reconciliationStatus: 'clean',
      startupStatus: 'normal',
      updatedAt: '2026-07-12T17:00:00.000Z',
    });

    expect(
      onboardingReducer(pending, {
        project,
        requestId: '55555555-5555-4555-8555-555555555555',
        token: 1,
        type: 'onboarding-project-activated',
      }),
    ).toBe(pending);
    expect(
      onboardingReducer(pending, {
        project,
        requestId: '55555555-5555-4555-8555-555555555555',
        token: 2,
        type: 'onboarding-project-activated',
      }).activeProject,
    ).toEqual(project);
  });

  it('restores the original confirm token when cancellation loses the race', () => {
    const confirming = onboardingReducer(INITIAL_ONBOARDING_STATE, {
      kind: 'confirm-import',
      requestId: '55555555-5555-4555-8555-555555555555',
      token: 7,
      type: 'onboarding-operation-started',
    });
    const cancelling = onboardingReducer(confirming, {
      kind: 'cancel-import',
      requestId: '77777777-7777-4777-8777-777777777777',
      targetConfirmRequestId: '55555555-5555-4555-8555-555555555555',
      targetConfirmToken: 7,
      token: 8,
      type: 'onboarding-operation-started',
    });
    const resumed = onboardingReducer(cancelling, {
      cancelled: false,
      targetRequestId: '55555555-5555-4555-8555-555555555555',
      token: 8,
      type: 'onboarding-import-cancelled',
    });

    expect(resumed.pending).toMatchObject({
      kind: 'confirm-import',
      requestId: '55555555-5555-4555-8555-555555555555',
      token: 7,
    });
  });
});
