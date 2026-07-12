import type { ProjectArtifactInventoryState } from '../../contracts/artifact-workspace.js';

type ReadyInventory = Extract<ProjectArtifactInventoryState, { status: 'ready' }>;
export type ProjectArtifactSummary = ReadyInventory['artifacts'][number];

export interface ProjectArtifactGroup {
  readonly artifacts: readonly ProjectArtifactSummary[];
  readonly key: string;
  readonly label: string;
}

export type ProjectNavigatorState =
  | { readonly filter: string; readonly status: 'idle' }
  | { readonly filter: string; readonly requestToken: number; readonly status: 'loading' }
  | { readonly filter: string; readonly requestToken: number; readonly status: 'no-project' }
  | (ReadyInventory & { readonly filter: string; readonly requestToken: number })
  | {
      readonly filter: string;
      readonly reason:
        | 'ARTIFACT_UNAVAILABLE'
        | 'INTERNAL_ERROR'
        | 'INVALID_REQUEST'
        | 'INVALID_RESPONSE'
        | 'NO_ACTIVE_PROJECT'
        | 'STALE_PROJECT'
        | 'UNAUTHORIZED_SENDER'
        | 'UNEXPECTED_FAILURE';
      readonly requestToken: number;
      readonly status: 'failed';
    };

export type ProjectNavigatorAction =
  | { readonly requestToken: number; readonly type: 'project-artifacts-load-started' }
  | {
      readonly requestToken: number;
      readonly type: 'project-artifacts-load-succeeded';
      readonly value: ProjectArtifactInventoryState;
    }
  | {
      readonly reason: Extract<ProjectNavigatorState, { status: 'failed' }>['reason'];
      readonly requestToken: number;
      readonly type: 'project-artifacts-load-failed';
    }
  | { readonly filter: string; readonly type: 'project-artifacts-filter-changed' }
  | { readonly type: 'project-artifacts-cleared' };

export const INITIAL_PROJECT_NAVIGATOR_STATE: ProjectNavigatorState = {
  filter: '',
  status: 'idle',
};

function compareText(left: string, right: string): number {
  const leftKey = left.toLowerCase();
  const rightKey = right.toLowerCase();
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}

export function filterProjectArtifacts(
  artifacts: readonly ProjectArtifactSummary[],
  filter: string,
): readonly ProjectArtifactSummary[] {
  const query = filter.trim().toLowerCase();
  return query.length === 0
    ? artifacts
    : artifacts.filter(({ title }) => title.toLowerCase().includes(query));
}

export function groupProjectArtifacts(
  artifacts: readonly ProjectArtifactSummary[],
  filter: string,
): readonly ProjectArtifactGroup[] {
  const groups = new Map<string, { artifacts: ProjectArtifactSummary[]; label: string }>();
  for (const artifact of filterProjectArtifacts(artifacts, filter)) {
    const group = groups.get(artifact.artifactType.key) ?? {
      artifacts: [],
      label: artifact.artifactType.label,
    };
    group.artifacts.push(artifact);
    groups.set(artifact.artifactType.key, group);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      artifacts: group.artifacts.sort(
        (left, right) =>
          compareText(left.title, right.title) || compareText(left.artifactId, right.artifactId),
      ),
      key,
      label: group.label,
    }))
    .sort(
      (left, right) => compareText(left.label, right.label) || compareText(left.key, right.key),
    );
}

export function preferredArtifact(
  artifacts: readonly ProjectArtifactSummary[],
): ProjectArtifactSummary | undefined {
  const ordered = groupProjectArtifacts(artifacts, '').flatMap((group) => group.artifacts);
  return ordered.find(({ artifactType }) => artifactType.key === 'manuscript') ?? ordered[0];
}

export function projectNavigatorReducer(
  state: ProjectNavigatorState,
  action: ProjectNavigatorAction,
): ProjectNavigatorState {
  switch (action.type) {
    case 'project-artifacts-load-started':
      return { filter: state.filter, requestToken: action.requestToken, status: 'loading' };
    case 'project-artifacts-load-succeeded':
      if (state.status !== 'loading' || state.requestToken !== action.requestToken) return state;
      return action.value.status === 'no-project'
        ? { filter: state.filter, requestToken: action.requestToken, status: 'no-project' }
        : { ...action.value, filter: state.filter, requestToken: action.requestToken };
    case 'project-artifacts-load-failed':
      if (state.status !== 'loading' || state.requestToken !== action.requestToken) return state;
      return {
        filter: state.filter,
        reason: action.reason,
        requestToken: action.requestToken,
        status: 'failed',
      };
    case 'project-artifacts-filter-changed':
      return action.filter === state.filter ? state : { ...state, filter: action.filter };
    case 'project-artifacts-cleared':
      return INITIAL_PROJECT_NAVIGATOR_STATE;
  }
}
