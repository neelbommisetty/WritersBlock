import React from 'react';

import type { DesktopApi } from '../contracts/desktop-api.js';
import { OnboardingScreen } from './onboarding/onboarding-screen.js';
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
  checkHealth,
  onboarding,
  onboardingController,
  selectSpace,
  state,
}: WorkspaceContextValue) {
  return (
    <ThreeSpaceShell
      health={createHealthPresentation(state.health, checkHealth)}
      onSelectSpace={selectSpace}
      projectContent={<OnboardingScreen controller={onboardingController} state={onboarding} />}
      selectedSpace={state.selectedSpace}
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
