import React from 'react';

import type {
  ManuscriptWorkspaceDispatch,
  ManuscriptWorkspaceState,
} from '../state/manuscript-state.js';
import { canEditManuscript, canSaveManuscript } from '../state/manuscript-state.js';
import { MarkdownEditor } from './markdown-editor.js';

export interface ManuscriptWorkspaceProps {
  readonly dispatch: ManuscriptWorkspaceDispatch;
  readonly state: ManuscriptWorkspaceState;
}

export function ManuscriptWorkspace({ dispatch, state }: ManuscriptWorkspaceProps) {
  if (state.status === 'idle' || state.status === 'loading') {
    return <p className="manuscript-workspace__status">Opening the active manuscript…</p>;
  }
  if (state.status === 'no-project') {
    return <p className="manuscript-workspace__status">Open a project to begin writing.</p>;
  }
  if (state.status === 'no-manuscript') {
    return (
      <p className="manuscript-workspace__status">This project has no active manuscript yet.</p>
    );
  }
  if (state.status === 'too-large') {
    return (
      <p className="manuscript-workspace__status">
        <strong>{state.manuscript.title}</strong> is too large for this MVP editor.
      </p>
    );
  }
  if (state.status === 'failed') {
    return (
      <p className="manuscript-workspace__status" role="alert">
        The manuscript could not be opened. Return to Project and try opening it again.
      </p>
    );
  }

  const editable = canEditManuscript(state);
  const warnings = [
    state.manuscript.availability === 'missing'
      ? 'The Markdown file is missing. This history copy is read-only; restore the file and reopen the project.'
      : null,
    state.manuscript.projectState === 'needs-review'
      ? 'The project files need review. Resolve them, then reopen the project before editing.'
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
          ? 'This manuscript changed outside this draft. Reopen the project before saving again.'
          : 'The draft could not be saved. Your changes are still here; try saving again.';

  return (
    <div className="manuscript-workspace">
      <header className="manuscript-workspace__header">
        <div>
          <p>Active manuscript</p>
          <h3>{state.manuscript.title}</h3>
        </div>
        <span aria-live="polite" role="status">
          {saveLabel}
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
        disabled={!editable}
        label={`${state.manuscript.title} Markdown`}
        onChange={(markdown) => dispatch({ markdown, type: 'manuscript-draft-changed' })}
        onSelectionChange={(selection) =>
          dispatch({ selection, type: 'manuscript-selection-changed' })
        }
        value={state.draft}
      />
      <div className="manuscript-workspace__save-controls">
        <p className="manuscript-workspace__note">
          Saving creates a durable manuscript version in this project.
        </p>
        {requiresProjectReopen ? null : (
          <button
            disabled={canReloadSavedVersion ? false : !canSaveManuscript(state)}
            onClick={() =>
              dispatch({
                type: canReloadSavedVersion
                  ? 'manuscript-reload-requested'
                  : 'manuscript-save-requested',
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
    </div>
  );
}
