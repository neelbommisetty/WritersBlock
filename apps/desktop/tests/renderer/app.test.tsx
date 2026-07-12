import { createProjectId } from '@writers-block/writing-project-domain';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { createHealthPresentation, WorkspaceView } from '../../src/renderer/app.js';
import { ProjectSummarySchema } from '../../src/contracts/project-onboarding.js';
import {
  GenericRecoveryView,
  RendererErrorBoundary,
} from '../../src/renderer/recovery-boundary.js';
import { INITIAL_ONBOARDING_STATE } from '../../src/renderer/state/index.js';
import {
  INITIAL_ARTIFACT_WORKSPACE_STATE,
  INITIAL_COLLABORATION_STATE,
  INITIAL_PROJECT_NAVIGATOR_STATE,
  type ArtifactController,
  type CollaborationController,
  type OnboardingController,
  type ProjectNavigatorController,
  type WorkspaceState,
} from '../../src/renderer/state/index.js';

const onboardingController: OnboardingController = {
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

const artifactController: ArtifactController = {
  clear: vi.fn(),
  load: vi.fn(),
  reload: vi.fn(),
  save: vi.fn(),
};

const collaborationController: CollaborationController = {
  cancel: vi.fn(() => Promise.resolve()),
  clear: vi.fn(),
  decideProposal: vi.fn(() => Promise.resolve()),
  dismissStaleProposal: vi.fn(),
  run: vi.fn(() => Promise.resolve()),
};

const projectNavigatorController: ProjectNavigatorController = {
  clear: vi.fn(),
  load: vi.fn(),
};

function renderWorkspace(state: WorkspaceState, onboarding = INITIAL_ONBOARDING_STATE): string {
  return renderToStaticMarkup(
    <WorkspaceView
      artifact={INITIAL_ARTIFACT_WORKSPACE_STATE}
      artifactController={artifactController}
      artifactDispatch={vi.fn()}
      checkHealth={vi.fn()}
      collaboration={INITIAL_COLLABORATION_STATE}
      collaborationController={collaborationController}
      collaborationDispatch={vi.fn()}
      navigateToCitation={vi.fn()}
      onboarding={onboarding}
      onboardingController={onboardingController}
      projectNavigator={INITIAL_PROJECT_NAVIGATOR_STATE}
      projectNavigatorController={projectNavigatorController}
      projectNavigatorDispatch={vi.fn()}
      selectSpace={vi.fn()}
      state={state}
    />,
  );
}

describe('renderer app integration', () => {
  it.each(['project', 'work', 'collaboration'] as const)(
    'renders %s selection through the connected view contract',
    (selectedSpace) => {
      const markup = renderWorkspace({
        health: { appVersion: '0.1.0', requestToken: 1, status: 'healthy' },
        selectedSpace,
      });

      expect(markup).toContain(
        `aria-controls="workspace-space-${selectedSpace}" aria-pressed="true"`,
      );
      expect(markup).toContain('Desktop connected');
    },
  );

  it('wires the Collaboration pane for an active project', () => {
    const activeProject = ProjectSummarySchema.parse({
      artifactCount: 1,
      description: null,
      id: createProjectId(),
      missingArtifactCount: 0,
      name: 'Harbor novel',
      reconciliationStatus: 'clean',
      startupStatus: 'normal',
      updatedAt: '2026-07-12T21:40:00.000Z',
    });
    const markup = renderWorkspace(
      {
        health: { appVersion: '0.1.0', requestToken: 1, status: 'healthy' },
        selectedSpace: 'collaboration',
      },
      { ...INITIAL_ONBOARDING_STATE, activeProject },
    );

    expect(markup).toContain('Ask about this writing project');
    expect(markup).toContain('No artifact selected');
  });

  it('maps health states to fixed, non-sensitive presentation copy', () => {
    const checkHealth = vi.fn(() => Promise.resolve());

    expect(createHealthPresentation({ requestToken: 0, status: 'idle' }, checkHealth)).toEqual({
      label: 'Checking desktop connection…',
      tone: 'checking',
    });
    expect(
      createHealthPresentation(
        { reason: 'LIFECYCLE_CLOSING', requestToken: 2, status: 'unavailable' },
        checkHealth,
      ),
    ).toEqual({ label: 'Desktop is closing', tone: 'closing' });

    const unavailable = createHealthPresentation(
      { reason: 'INTERNAL_ERROR', requestToken: 3, status: 'unavailable' },
      checkHealth,
    );
    expect(unavailable.label).toBe('Desktop connection unavailable');
    expect(unavailable.tone).toBe('unavailable');
    unavailable.onRetry?.();
    expect(checkHealth).toHaveBeenCalledOnce();
  });

  it('reduces thrown values to a boolean failure state', () => {
    const sensitive = new Error('/Users/writer/secret.md API_KEY=private prompt text');

    expect(RendererErrorBoundary.getDerivedStateFromError(sensitive)).toEqual({ failed: true });
    expect(JSON.stringify(RendererErrorBoundary.getDerivedStateFromError(sensitive))).not.toContain(
      'secret',
    );
  });

  it('renders only generic recovery copy and an explicit action', () => {
    const markup = renderToStaticMarkup(<GenericRecoveryView onRecover={vi.fn()} />);

    expect(markup).toContain('WritersBlock needs a fresh page.');
    expect(markup).toContain('Reload workspace');
    for (const sensitiveText of ['secret.md', 'API_KEY', 'prompt text', 'provider', 'stack']) {
      expect(markup).not.toContain(sensitiveText);
    }
  });
});
