import React from 'react';

import type {
  ManuscriptWorkspaceAction,
  ManuscriptWorkspaceState,
} from '../state/manuscript-state.js';
import { MarkdownEditor } from './markdown-editor.js';

export interface ManuscriptWorkspaceProps {
  readonly dispatch: (action: ManuscriptWorkspaceAction) => void;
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

  const warnings = [
    state.manuscript.availability === 'missing'
      ? 'The Markdown file is missing; this readable copy comes from project history.'
      : null,
    state.manuscript.projectState === 'needs-review'
      ? 'The project needs filesystem review. Editing remains temporary.'
      : null,
  ].filter((warning): warning is string => warning !== null);

  return (
    <div className="manuscript-workspace">
      <header className="manuscript-workspace__header">
        <div>
          <p>Active manuscript</p>
          <h3>{state.manuscript.title}</h3>
        </div>
        <span>Temporary draft</span>
      </header>
      {warnings.map((warning) => (
        <p className="manuscript-workspace__warning" key={warning} role="status">
          {warning}
        </p>
      ))}
      <MarkdownEditor
        label={`${state.manuscript.title} Markdown`}
        onChange={(markdown) => dispatch({ markdown, type: 'manuscript-draft-changed' })}
        onSelectionChange={(selection) =>
          dispatch({ selection, type: 'manuscript-selection-changed' })
        }
        value={state.draft}
      />
      <p className="manuscript-workspace__note">
        Changes stay in this window for now. Saving immutable revisions arrives in the next slice.
      </p>
    </div>
  );
}
