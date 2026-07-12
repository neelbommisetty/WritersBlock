import React from 'react';

import type { DesktopApi } from '../contracts/desktop-api.js';
import { CollaborationPane } from './collaboration/collaboration-pane.js';
import { ArtifactWorkspace } from './editor/artifact-workspace.js';
import { OnboardingScreen } from './onboarding/onboarding-screen.js';
import { ProjectNavigator } from './project/project-navigator.js';
import { ThreeSpaceShell, type ShellHealthPresentation } from './shell/index.js';
import {
  type DesktopHealthState,
  useWorkspaceState,
  type WorkspaceContextValue,
  WorkspaceStateProvider,
} from './state/index.js';

export function createHealthPresentation(
  health: DesktopHealthState,
  checkHealth: () => Promise<void>,
): ShellHealthPresentation {
  switch (health.status) {
    case 'idle':
    case 'checking':
      return { label: 'Checking desktop connection…', tone: 'checking' };
    case 'healthy':
      return { label: 'Desktop connected', tone: 'connected' };
    case 'unavailable':
      if (health.reason === 'LIFECYCLE_CLOSING') {
        return { label: 'Desktop is closing', tone: 'closing' };
      }
      return {
        label: 'Desktop connection unavailable',
        onRetry: () => {
          void checkHealth();
        },
        tone: 'unavailable',
      };
  }
}

export function WorkspaceView({
  artifact,
  artifactDispatch,
  artifactHistory,
  artifactHistoryController,
  checkHealth,
  collaboration,
  collaborationController,
  collaborationDispatch,
  navigateToCitation,
  onboarding,
  onboardingController,
  projectNavigator,
  projectNavigatorController,
  projectNavigatorDispatch,
  selectSpace,
  state,
}: WorkspaceContextValue) {
  return (
    <ThreeSpaceShell
      collaborationContent={
        onboarding.activeProject === null ? undefined : (
          <CollaborationPane
            artifact={artifact}
            onCancel={() => void collaborationController.cancel()}
            onCitationNavigate={navigateToCitation}
            onDecideProposal={(action) => void collaborationController.decideProposal(action)}
            onDismissStaleProposal={() => collaborationController.dismissStaleProposal()}
            onInstructionChange={(instruction) =>
              collaborationDispatch({ instruction, type: 'collaboration-instruction-changed' })
            }
            onModeChange={(mode) =>
              collaborationDispatch({ mode, type: 'collaboration-mode-changed' })
            }
            onRun={() => void collaborationController.run()}
            state={collaboration}
          />
        )
      }
      health={createHealthPresentation(state.health, checkHealth)}
      onSelectSpace={selectSpace}
      projectContent={
        onboarding.activeProject === null ? (
          <OnboardingScreen controller={onboardingController} state={onboarding} />
        ) : (
          <ProjectNavigator
            artifactDispatch={artifactDispatch}
            artifactState={artifact}
            dispatch={projectNavigatorDispatch}
            onRetry={() => void projectNavigatorController.load()}
            project={onboarding.activeProject}
            state={projectNavigator}
          />
        )
      }
      selectedSpace={state.selectedSpace}
      workContent={
        onboarding.activeProject === null ? undefined : (
          <ArtifactWorkspace
            dispatch={artifactDispatch}
            history={artifactHistory}
            historyController={artifactHistoryController}
            state={artifact}
          />
        )
      }
    />
  );
}

function ConnectedWorkspaceView() {
  return <WorkspaceView {...useWorkspaceState()} />;
}

export interface AppProps {
  readonly api: DesktopApi;
}

export function App({ api }: AppProps) {
  return (
    <WorkspaceStateProvider api={api}>
      <ConnectedWorkspaceView />
    </WorkspaceStateProvider>
  );
}
