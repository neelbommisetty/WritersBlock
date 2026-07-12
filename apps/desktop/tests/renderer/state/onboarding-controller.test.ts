import { describe, expect, it, vi } from 'vitest';

import type { DesktopApi } from '../../../src/contracts/desktop-api.js';
import {
  DirectorySelectionSchema,
  ImportPreviewSchema,
} from '../../../src/contracts/project-onboarding.js';
import { createOnboardingController } from '../../../src/renderer/state/onboarding-controller.js';
import {
  INITIAL_ONBOARDING_STATE,
  type OnboardingAction,
  type OnboardingState,
  onboardingReducer,
} from '../../../src/renderer/state/onboarding-state.js';

function createApi(): DesktopApi {
  return {
    cancelAgent: vi.fn(),
    decideProposal: vi.fn(),
    cancelImport: vi.fn(),
    confirmImport: vi.fn(),
    createProject: vi.fn(),
    health: vi.fn(),
    listProjectArtifacts: vi.fn(),
    listArtifactVersions: vi.fn(),
    onLifecycleStatus: vi.fn(() => vi.fn()),
    openProject: vi.fn(),
    openRecentProject: vi.fn(),
    previewImport: vi.fn(),
    readArtifact: vi.fn(),
    runAgent: vi.fn(),
    saveArtifact: vi.fn(),
    restoreArtifactVersion: vi.fn(),
    selectDirectory: vi.fn(),
  };
}

describe('onboarding controller', () => {
  it('maps a rejected bridge call to a bounded retryable failure', async () => {
    const api = createApi();
    const selectDirectory = vi
      .spyOn(api, 'selectDirectory')
      .mockRejectedValue(new Error('/Users/writer/private.md provider payload'));
    let state = INITIAL_ONBOARDING_STATE;
    const dispatch = (action: OnboardingAction) => {
      state = onboardingReducer(state, action);
    };
    const controller = createOnboardingController({
      api,
      createRequestId: () => '11111111-1111-4111-8111-111111111111',
      dispatch,
      getState: () => state,
    });

    await controller.selectCreateDirectory();

    expect(state.pending).toBeNull();
    expect(state.failure).toEqual({ code: 'INTERNAL_ERROR', recoveryAction: 'retry' });
    expect(JSON.stringify(state)).not.toContain('private.md');
    expect(JSON.stringify(state)).not.toContain('provider payload');
    expect(selectDirectory).toHaveBeenCalledOnce();
  });

  it('uses the newly selected import destination without waiting for a React render', async () => {
    const api = createApi();
    const preview = ImportPreviewSchema.parse({
      counts: { included: 1, issues: 0, supported: 1 },
      items: [
        {
          artifactType: 'manuscript',
          id: '22222222-2222-4222-8222-222222222222',
          included: true,
          order: 0,
          sourceKind: 'markdown',
          sourceLabel: 'One.md',
          targetRelativePath: 'manuscript/one.md',
          title: 'One',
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
    const staleReactState: OnboardingState = {
      ...INITIAL_ONBOARDING_STATE,
      flow: { corrections, destination: null, kind: 'import-review', preview },
    };
    vi.spyOn(api, 'selectDirectory').mockResolvedValue({
      ok: true,
      requestId: '55555555-5555-4555-8555-555555555555',
      value: DirectorySelectionSchema.parse({
        displayName: 'Writing Projects',
        grantId: '66666666-6666-4666-8666-666666666666',
      }),
    });
    const confirmImport = vi.spyOn(api, 'confirmImport').mockResolvedValue({
      error: {
        code: 'DESTINATION_EXISTS',
        recoveryAction: 'choose-another-folder',
        requestId: '77777777-7777-4777-8777-777777777777',
      },
      ok: false,
    });
    const requestIds = [
      '55555555-5555-4555-8555-555555555555',
      '77777777-7777-4777-8777-777777777777',
    ];
    const controller = createOnboardingController({
      api,
      createRequestId: () => requestIds.shift()!,
      dispatch: vi.fn(),
      getState: () => staleReactState,
    });

    await controller.confirmImport({
      destinationName: 'draft-writersblock',
      projectDescription: null,
      projectName: 'Draft',
    });

    expect(confirmImport).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationGrantId: '66666666-6666-4666-8666-666666666666',
        previewId: preview.previewId,
      }),
    );
  });
});
