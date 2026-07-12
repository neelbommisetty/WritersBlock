import React from 'react';

import type { ArtifactWorkspaceState } from '../state/artifact-state.js';

export interface SelectionContextProps {
  readonly state: ArtifactWorkspaceState;
}

export function SelectionContext({ state }: SelectionContextProps) {
  if (state.status === 'too-large') {
    return (
      <div className="selection-context">
        <p>Current artifact</p>
        <h3>{state.artifact.title}</h3>
        <p>This artifact is too large to establish a text selection in this editor.</p>
      </div>
    );
  }
  if (state.status !== 'ready') {
    return (
      <p className="manuscript-workspace__status">Open an artifact in Work to establish context.</p>
    );
  }
  const selected = state.selection.text.trim();
  return (
    <div className="selection-context">
      <p>Current artifact</p>
      <h3>{state.artifact.title}</h3>
      <p>
        {selected.length === 0
          ? 'No passage is selected in the editor.'
          : `Selected passage: “${selected.slice(0, 240)}${selected.length > 240 ? '…' : ''}”`}
      </p>
      <small>
        Range {state.selection.start}–{state.selection.end} · UTF-16 code units
      </small>
    </div>
  );
}
