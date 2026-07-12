import React from 'react';

import {
  canEditArtifact,
  canSaveArtifact,
  type ArtifactWorkspaceDispatch,
  type ArtifactWorkspaceState,
} from '../state/artifact-state.js';
import { MarkdownEditor } from './markdown-editor.js';
import type { ArtifactHistoryController } from '../state/artifact-history-controller.js';
import type { ArtifactHistoryState } from '../state/artifact-history-state.js';
import { ArtifactVersionHistory } from './artifact-version-history.js';

export interface ArtifactWorkspaceProps {
  readonly dispatch: ArtifactWorkspaceDispatch;
  readonly history?: ArtifactHistoryState;
  readonly historyController?: ArtifactHistoryController;
  readonly state: ArtifactWorkspaceState;
}

export function ArtifactWorkspace({
  dispatch,
  history,
  historyController,
  state,
}: ArtifactWorkspaceProps) {
  if (state.status === 'idle') {
    return <p className="manuscript-workspace__status">Select an artifact in Project to begin.</p>;
  }
  if (state.status === 'loading') {
    return <p className="manuscript-workspace__status">Opening the selected artifact…</p>;
  }
  if (state.status === 'too-large') {
    return (
      <p className="manuscript-workspace__status">
        <strong>{state.artifact.title}</strong> is too large for this MVP editor.
      </p>
    );
  }
  if (state.status === 'failed') {
    return (
      <p className="manuscript-workspace__status" role="alert">
        The artifact could not be opened. Return to Project and try again.
      </p>
    );
  }

  const editable = canEditArtifact(state);
  const restoringVersion = history?.status === 'ready' && history.restore.status === 'restoring';
  const warnings = [
    state.artifact.availability === 'missing'
      ? 'The Markdown file is missing. This history copy is read-only; restore the file and reopen the project.'
      : null,
    state.artifact.projectState === 'needs-review'
      ? 'The project files need review. Resolve them, then reopen the project before editing.'
      : null,
    state.selectionFailure !== undefined
      ? 'The requested artifact could not be opened. The current artifact remains selected.'
      : null,
  ].filter((warning): warning is string => warning !== null);
  const saveLabel =
    state.save.status === 'saved'
      ? 'Saved'
      : state.save.status === 'dirty'
        ? 'Unsaved changes'
        : state.save.status === 'saving'
          ? 'Saving…'
          : 'Save failed';
  const canReloadSavedVersion =
    state.save.status === 'failed' &&
    (state.save.reason === 'SAVE_CONFLICT' || state.save.reason === 'STALE_VERSION');
  const requiresProjectReopen =
    state.save.status === 'failed' &&
    state.save.recoveryAction !== 'retry' &&
    !canReloadSavedVersion;
  const saveFailureCopy =
    state.save.status !== 'failed'
      ? null
      : state.save.recoveryAction === 'review-files-and-reopen'
        ? 'The project files changed or need review. Resolve them, then reopen the project.'
        : state.save.recoveryAction === 'reopen-project'
          ? 'This artifact changed outside this draft. Reload its saved version before saving again.'
          : 'The draft could not be saved. Your changes are still here; try saving again.';

  return (
    <div className="manuscript-workspace">
      <header className="manuscript-workspace__header">
        <div>
          <p>{state.artifact.artifactType.label}</p>
          <h3>{state.artifact.title}</h3>
        </div>
        <span aria-live="polite" role="status">
          {state.pendingSelection === undefined ? saveLabel : 'Opening another artifact…'}
        </span>
      </header>
      {warnings.map((warning) => (
        <p className="manuscript-workspace__warning" key={warning} role="status">
          {warning}
        </p>
      ))}
      {saveFailureCopy === null ? null : (
        <p className="manuscript-workspace__warning" role="alert">
          {saveFailureCopy}
        </p>
      )}
      <MarkdownEditor
        disabled={!editable || restoringVersion}
        label={`${state.artifact.title} Markdown`}
        onChange={(markdown) => dispatch({ markdown, type: 'artifact-draft-changed' })}
        onSelectionChange={(selection) =>
          dispatch({ selection, type: 'artifact-selection-changed' })
        }
        value={state.draft}
      />
      <div className="manuscript-workspace__save-controls">
        <p className="manuscript-workspace__note">
          Saving creates a durable version of this artifact in the project.
        </p>
        {requiresProjectReopen ? null : (
          <button
            disabled={restoringVersion || (canReloadSavedVersion ? false : !canSaveArtifact(state))}
            onClick={() =>
              dispatch({
                type: canReloadSavedVersion
                  ? 'artifact-reload-requested'
                  : 'artifact-save-requested',
              })
            }
            type="button"
          >
            {canReloadSavedVersion
              ? 'Reload saved version'
              : state.save.status === 'failed'
                ? 'Retry save'
                : state.save.status === 'saving'
                  ? 'Saving…'
                  : 'Save'}
          </button>
        )}
      </div>
      {history === undefined || historyController === undefined ? null : (
        <ArtifactVersionHistory controller={historyController} history={history} state={state} />
      )}
    </div>
  );
}
