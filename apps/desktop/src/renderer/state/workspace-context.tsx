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
import type { CollaborationCitation } from '../../contracts/collaboration.js';
import { createArtifactController, type ArtifactController } from './artifact-controller.js';
import {
  createArtifactHistoryController,
  type ArtifactHistoryController,
} from './artifact-history-controller.js';
import {
  artifactHistoryReducer,
  INITIAL_ARTIFACT_HISTORY_STATE,
  type ArtifactHistoryState,
} from './artifact-history-state.js';
import {
  artifactWorkspaceReducer,
  canSwitchArtifact,
  INITIAL_ARTIFACT_WORKSPACE_STATE,
  type ArtifactWorkspaceDispatch,
  type ArtifactWorkspaceState,
} from './artifact-state.js';
import {
  createCollaborationController,
  type CollaborationController,
} from './collaboration-controller.js';
import {
  collaborationReducer,
  INITIAL_COLLABORATION_STATE,
  type CollaborationAction,
  type CollaborationState,
} from './collaboration-state.js';
import { createHealthController } from './health-controller.js';
import {
  createProjectNavigatorController,
  type ProjectNavigatorController,
} from './project-navigator-controller.js';
import {
  INITIAL_PROJECT_NAVIGATOR_STATE,
  preferredArtifact,
  projectNavigatorReducer,
  type ProjectNavigatorAction,
  type ProjectNavigatorState,
} from './project-navigator-state.js';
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
  readonly artifact: ArtifactWorkspaceState;
  readonly artifactController: ArtifactController;
  readonly artifactDispatch: ArtifactWorkspaceDispatch;
  readonly artifactHistory?: ArtifactHistoryState;
  readonly artifactHistoryController?: ArtifactHistoryController;
  readonly checkHealth: () => Promise<void>;
  readonly collaboration: CollaborationState;
  readonly collaborationController: CollaborationController;
  readonly collaborationDispatch: (action: CollaborationAction) => void;
  readonly navigateToCitation: (citation: CollaborationCitation) => void;
  readonly onboarding: OnboardingState;
  readonly onboardingController: OnboardingController;
  readonly projectNavigator: ProjectNavigatorState;
  readonly projectNavigatorController: ProjectNavigatorController;
  readonly projectNavigatorDispatch: (action: ProjectNavigatorAction) => void;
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
  const [artifact, artifactReducerDispatch] = useReducer(
    artifactWorkspaceReducer,
    INITIAL_ARTIFACT_WORKSPACE_STATE,
  );
  const [artifactHistory, artifactHistoryDispatch] = useReducer(
    artifactHistoryReducer,
    INITIAL_ARTIFACT_HISTORY_STATE,
  );
  const [collaboration, collaborationDispatch] = useReducer(
    collaborationReducer,
    INITIAL_COLLABORATION_STATE,
  );
  const [projectNavigator, projectNavigatorDispatch] = useReducer(
    projectNavigatorReducer,
    INITIAL_PROJECT_NAVIGATOR_STATE,
  );
  const artifactRef = useRef(artifact);
  artifactRef.current = artifact;
  const artifactHistoryRef = useRef(artifactHistory);
  artifactHistoryRef.current = artifactHistory;
  const onboardingRef = useRef(onboarding);
  onboardingRef.current = onboarding;
  const collaborationRef = useRef(collaboration);
  collaborationRef.current = collaboration;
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
  const artifactController = useMemo(
    () =>
      createArtifactController({
        api,
        canOperate: () =>
          !(
            artifactHistoryRef.current.status === 'ready' &&
            artifactHistoryRef.current.restore.status === 'restoring'
          ),
        dispatch: artifactReducerDispatch,
        getState: () => artifactRef.current,
      }),
    [api],
  );
  const collaborationController = useMemo(
    () =>
      createCollaborationController({
        api,
        dispatch: collaborationDispatch,
        getArtifactState: () => artifactRef.current,
        getState: () => collaborationRef.current,
        reloadAcceptedArtifact: async () => {
          const refreshed = await artifactController.reload();
          if (refreshed === undefined) throw new Error('Artifact refresh failed.');
        },
      }),
    [api, artifactController],
  );
  const artifactHistoryController = useMemo(
    () =>
      createArtifactHistoryController({
        api,
        dispatch: artifactHistoryDispatch,
        getArtifactState: () => artifactRef.current,
        getState: () => artifactHistoryRef.current,
        reloadArtifact: () => artifactController.reload(),
      }),
    [api, artifactController],
  );
  const projectNavigatorController = useMemo(
    () => createProjectNavigatorController({ api, dispatch: projectNavigatorDispatch }),
    [api],
  );
  const artifactDispatch = useCallback<ArtifactWorkspaceDispatch>(
    (action) => {
      if (action.type === 'artifact-save-requested') {
        void artifactController.save();
        return;
      }
      if (action.type === 'artifact-reload-requested') {
        void artifactController.reload();
        return;
      }
      if (action.type === 'artifact-open-requested') {
        void artifactController.load(action.projectId, action.artifactId);
        return;
      }
      artifactReducerDispatch(action);
    },
    [artifactController],
  );

  useEffect(() => healthController.start(), [healthController]);
  useEffect(() => onboardingController.start(), [onboardingController]);
  const activeProjectId = onboarding.activeProject?.id;
  useEffect(() => {
    if (activeProjectId === undefined) {
      artifactController.clear();
      artifactHistoryController.clear();
      collaborationController.clear();
      projectNavigatorController.clear();
      return;
    }
    artifactController.clear();
    artifactHistoryController.clear();
    collaborationController.clear();
    void projectNavigatorController.load();
  }, [
    activeProjectId,
    artifactController,
    artifactHistoryController,
    collaborationController,
    projectNavigatorController,
  ]);

  const activeArtifactIdentity =
    artifact.status === 'ready'
      ? `${artifact.artifact.projectId}:${artifact.artifact.artifactId}`
      : undefined;
  useEffect(() => {
    artifactHistoryController.clear();
  }, [activeArtifactIdentity, artifactHistoryController]);
  const activeArtifactVersionId =
    artifact.status === 'ready' ? artifact.artifact.versionId : undefined;
  useEffect(() => {
    if (
      activeArtifactVersionId !== undefined &&
      artifactHistory.status === 'ready' &&
      artifactHistory.currentVersionId !== activeArtifactVersionId &&
      artifactHistory.restore.status !== 'restoring'
    ) {
      void artifactHistoryController.load();
    }
  }, [activeArtifactVersionId, artifactHistory, artifactHistoryController]);

  useEffect(() => {
    if (
      projectNavigator.status !== 'ready' ||
      projectNavigator.artifacts.length === 0 ||
      artifact.status !== 'idle'
    ) {
      return;
    }
    const initial = preferredArtifact(projectNavigator.artifacts);
    if (initial !== undefined) {
      void artifactController.load(projectNavigator.projectId, initial.artifactId);
    }
  }, [artifact.status, artifactController, projectNavigator]);

  const selectSpace = useCallback((space: WorkspaceSpace): void => {
    dispatch({ space, type: 'space-selected' });
  }, []);
  const checkHealth = useCallback(
    (): Promise<void> => healthController.checkHealth(),
    [healthController],
  );
  const navigateToCitation = useCallback(
    (citation: CollaborationCitation): void => {
      const projectId = onboardingRef.current.activeProject?.id;
      if (projectId === undefined || !canSwitchArtifact(artifactRef.current)) return;
      void artifactController.load(projectId, citation.artifactId);
      dispatch({ space: 'work', type: 'space-selected' });
    },
    [artifactController],
  );
  const value = useMemo(
    () => ({
      artifact,
      artifactController,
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
    }),
    [
      checkHealth,
      collaboration,
      collaborationController,
      artifact,
      artifactController,
      artifactDispatch,
      artifactHistory,
      artifactHistoryController,
      onboarding,
      onboardingController,
      projectNavigator,
      projectNavigatorController,
      navigateToCitation,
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
