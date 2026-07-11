import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from 'react';

import type { DesktopApi } from '../../contracts/desktop-api.js';
import { createHealthController } from './health-controller.js';
import {
  INITIAL_WORKSPACE_STATE,
  type WorkspaceSpace,
  type WorkspaceState,
  workspaceReducer,
} from './workspace-state.js';

export interface WorkspaceContextValue {
  readonly checkHealth: () => Promise<void>;
  readonly selectSpace: (space: WorkspaceSpace) => void;
  readonly state: WorkspaceState;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export interface WorkspaceStateProviderProps extends PropsWithChildren {
  readonly api?: DesktopApi;
}

export function WorkspaceStateProvider({
  api = globalThis.window.writersBlock,
  children,
}: WorkspaceStateProviderProps) {
  const [state, dispatch] = useReducer(workspaceReducer, INITIAL_WORKSPACE_STATE);
  const healthController = useMemo(() => createHealthController({ api, dispatch }), [api]);

  useEffect(() => healthController.start(), [healthController]);

  const selectSpace = useCallback((space: WorkspaceSpace): void => {
    dispatch({ space, type: 'space-selected' });
  }, []);
  const checkHealth = useCallback(
    (): Promise<void> => healthController.checkHealth(),
    [healthController],
  );
  const value = useMemo(
    () => ({ checkHealth, selectSpace, state }),
    [checkHealth, selectSpace, state],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspaceState(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (context === null) {
    throw new Error('useWorkspaceState must be used within WorkspaceStateProvider.');
  }
  return context;
}
