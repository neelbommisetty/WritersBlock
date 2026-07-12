import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';

import type { DesktopApi } from '../../contracts/desktop-api.js';
import { createHealthController } from './health-controller.js';
import { createManuscriptController, type ManuscriptController } from './manuscript-controller.js';
import {
  INITIAL_MANUSCRIPT_WORKSPACE_STATE,
  manuscriptWorkspaceReducer,
  type ManuscriptWorkspaceDispatch,
  type ManuscriptWorkspaceState,
} from './manuscript-state.js';
import { createOnboardingController, type OnboardingController } from './onboarding-controller.js';
import {
  INITIAL_ONBOARDING_STATE,
  onboardingReducer,
  type OnboardingState,
} from './onboarding-state.js';
import {
  INITIAL_WORKSPACE_STATE,
  type WorkspaceSpace,
  type WorkspaceState,
  workspaceReducer,
} from './workspace-state.js';

export interface WorkspaceContextValue {
  readonly checkHealth: () => Promise<void>;
  readonly onboarding: OnboardingState;
  readonly onboardingController: OnboardingController;
  readonly manuscript: ManuscriptWorkspaceState;
  readonly manuscriptController: ManuscriptController;
  readonly manuscriptDispatch: ManuscriptWorkspaceDispatch;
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
  const [onboarding, onboardingDispatch] = useReducer(onboardingReducer, INITIAL_ONBOARDING_STATE);
  const [manuscript, manuscriptReducerDispatch] = useReducer(
    manuscriptWorkspaceReducer,
    INITIAL_MANUSCRIPT_WORKSPACE_STATE,
  );
  const manuscriptRef = useRef(manuscript);
  manuscriptRef.current = manuscript;
  const onboardingRef = useRef(onboarding);
  onboardingRef.current = onboarding;
  const healthController = useMemo(() => createHealthController({ api, dispatch }), [api]);
  const onboardingController = useMemo(
    () =>
      createOnboardingController({
        api,
        dispatch: onboardingDispatch,
        getState: () => onboardingRef.current,
      }),
    [api],
  );
  const manuscriptController = useMemo(
    () =>
      createManuscriptController({
        api,
        dispatch: manuscriptReducerDispatch,
        getState: () => manuscriptRef.current,
      }),
    [api],
  );
  const manuscriptDispatch = useCallback<ManuscriptWorkspaceDispatch>(
    (action) => {
      if (action.type === 'manuscript-save-requested') {
        void manuscriptController.save();
        return;
      }
      if (action.type === 'manuscript-reload-requested') {
        void manuscriptController.load();
        return;
      }
      manuscriptReducerDispatch(action);
    },
    [manuscriptController],
  );

  useEffect(() => healthController.start(), [healthController]);
  useEffect(() => onboardingController.start(), [onboardingController]);
  const activeProjectId = onboarding.activeProject?.id;
  useEffect(() => {
    if (activeProjectId === undefined) {
      manuscriptController.clear();
      return;
    }
    void manuscriptController.load();
  }, [activeProjectId, manuscriptController]);

  const selectSpace = useCallback((space: WorkspaceSpace): void => {
    dispatch({ space, type: 'space-selected' });
  }, []);
  const checkHealth = useCallback(
    (): Promise<void> => healthController.checkHealth(),
    [healthController],
  );
  const value = useMemo(
    () => ({
      checkHealth,
      manuscript,
      manuscriptController,
      manuscriptDispatch,
      onboarding,
      onboardingController,
      selectSpace,
      state,
    }),
    [
      checkHealth,
      manuscript,
      manuscriptController,
      onboarding,
      onboardingController,
      selectSpace,
      state,
    ],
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
