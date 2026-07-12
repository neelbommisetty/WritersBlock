import React from 'react';

import type { ManuscriptWorkspaceState } from '../state/manuscript-state.js';

export interface SelectionContextProps {
  readonly state: ManuscriptWorkspaceState;
}

export function SelectionContext({ state }: SelectionContextProps) {
  if (state.status !== 'ready') {
    return (
      <p className="manuscript-workspace__status">
        Open a manuscript in Work to establish context.
      </p>
    );
  }
  const selected = state.selection.text.trim();
  return (
    <div className="selection-context">
      <p>Current manuscript</p>
      <h3>{state.manuscript.title}</h3>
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
