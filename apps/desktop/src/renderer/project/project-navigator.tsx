import React from 'react';

import type { ProjectSummary } from '../../contracts/project-onboarding.js';
import {
  canSwitchArtifact,
  selectedArtifactId,
  type ArtifactWorkspaceDispatch,
  type ArtifactWorkspaceState,
} from '../state/artifact-state.js';
import {
  groupProjectArtifacts,
  type ProjectNavigatorAction,
  type ProjectNavigatorState,
} from '../state/project-navigator-state.js';

export interface ProjectNavigatorProps {
  readonly artifactDispatch: ArtifactWorkspaceDispatch;
  readonly artifactState: ArtifactWorkspaceState;
  readonly dispatch: (action: ProjectNavigatorAction) => void;
  readonly onRetry: () => void;
  readonly project: ProjectSummary;
  readonly state: ProjectNavigatorState;
}

export function ProjectNavigator({
  artifactDispatch,
  artifactState,
  dispatch,
  onRetry,
  project,
  state,
}: ProjectNavigatorProps) {
  if (state.status === 'idle' || state.status === 'loading') {
    return <p className="project-navigator__status">Gathering project artifacts…</p>;
  }
  if (state.status === 'no-project') {
    return <p className="project-navigator__status">Open a project to browse its artifacts.</p>;
  }
  if (state.status === 'failed') {
    return (
      <div className="project-navigator__status" role="alert">
        <p>The artifact list could not be opened.</p>
        <button onClick={onRetry} type="button">
          Try again
        </button>
      </div>
    );
  }

  const groups = groupProjectArtifacts(state.artifacts, state.filter);
  const selectedId = selectedArtifactId(artifactState);
  const pendingId =
    artifactState.status === 'ready' || artifactState.status === 'too-large'
      ? artifactState.pendingSelection?.artifactId
      : artifactState.status === 'loading'
        ? artifactState.artifactId
        : undefined;
  const switchingAllowed = canSwitchArtifact(artifactState);
  const selectedIsHidden =
    selectedId !== undefined &&
    state.filter.trim().length > 0 &&
    !groups.some((group) => group.artifacts.some(({ artifactId }) => artifactId === selectedId));

  return (
    <div className="project-navigator">
      <header className="project-navigator__header">
        <div>
          <p>Project open</p>
          <h3>{project.name}</h3>
          <span>{project.description ?? 'A local writing project.'}</span>
        </div>
        <dl>
          <div>
            <dt>Artifacts</dt>
            <dd>{state.artifacts.length}</dd>
          </div>
          <div>
            <dt>Project state</dt>
            <dd>{state.projectState === 'ready' ? 'Ready' : 'Needs review'}</dd>
          </div>
        </dl>
      </header>

      {state.projectState === 'needs-review' ? (
        <p className="project-navigator__warning" role="alert">
          Project files need review. Artifacts remain visible, but editing is read-only until the
          files are resolved and reopened.
        </p>
      ) : null}

      <div className="project-navigator__filter">
        <label htmlFor="project-artifact-filter">Filter artifacts by title</label>
        <input
          id="project-artifact-filter"
          onChange={(event) =>
            dispatch({
              filter: event.currentTarget.value,
              type: 'project-artifacts-filter-changed',
            })
          }
          placeholder="Chapter, outline, character…"
          type="search"
          value={state.filter}
        />
      </div>

      {!switchingAllowed && selectedId !== undefined ? (
        <p className="project-navigator__notice" role="status">
          Save or resolve the current draft before opening another artifact.
        </p>
      ) : null}
      {selectedIsHidden ? (
        <p className="project-navigator__notice" role="status">
          The current selection is hidden by this filter.
        </p>
      ) : null}

      {state.artifacts.length === 0 ? (
        <p className="project-navigator__empty">This project has no active artifacts yet.</p>
      ) : groups.length === 0 ? (
        <p className="project-navigator__empty">No artifact titles match this filter.</p>
      ) : (
        <div className="project-navigator__groups">
          {groups.map((group) => (
            <section aria-labelledby={`artifact-group-${group.key}`} key={group.key}>
              <h4 id={`artifact-group-${group.key}`}>{group.label}</h4>
              <ul>
                {group.artifacts.map((artifact) => {
                  const selected = artifact.artifactId === selectedId;
                  const pending = artifact.artifactId === pendingId;
                  return (
                    <li key={artifact.artifactId}>
                      <button
                        aria-busy={pending || undefined}
                        aria-current={selected ? 'true' : undefined}
                        disabled={
                          pending || (!selected && selectedId !== undefined && !switchingAllowed)
                        }
                        onClick={() =>
                          artifactDispatch({
                            artifactId: artifact.artifactId,
                            projectId: state.projectId,
                            type: 'artifact-open-requested',
                          })
                        }
                        type="button"
                      >
                        <span>{artifact.title}</span>
                        <small>
                          {selected ? 'Selected' : pending ? 'Opening…' : 'Open'}
                          {artifact.availability === 'missing' ? ' · Missing' : ''}
                          {state.projectState === 'needs-review' ? ' · Needs review' : ''}
                        </small>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
