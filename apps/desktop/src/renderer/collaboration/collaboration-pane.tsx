import React from 'react';

import {
  MAX_COLLABORATION_INSTRUCTION_CHARACTERS,
  type CollaborationCitation,
} from '../../contracts/collaboration.js';
import { canSwitchArtifact, type ArtifactWorkspaceState } from '../state/artifact-state.js';
import { canStartCollaborationRun, type CollaborationState } from '../state/collaboration-state.js';

export interface CollaborationPaneProps {
  readonly artifact: ArtifactWorkspaceState;
  readonly onCancel: () => void;
  readonly onCitationNavigate: (citation: CollaborationCitation) => void;
  readonly onInstructionChange: (instruction: string) => void;
  readonly onRun: () => void;
  readonly state: CollaborationState;
}

function isSavedActiveArtifact(
  artifact: ArtifactWorkspaceState,
): artifact is Extract<ArtifactWorkspaceState, { status: 'ready' }> {
  return (
    artifact.status === 'ready' &&
    artifact.pendingSelection === undefined &&
    artifact.artifact.availability === 'present' &&
    artifact.artifact.projectState === 'ready' &&
    artifact.save.status === 'saved'
  );
}

function contextCopy(artifact: ArtifactWorkspaceState): string {
  if (!isSavedActiveArtifact(artifact)) {
    return 'Open and save an available artifact before running a request.';
  }
  const { end, start } = artifact.selection;
  return end > start
    ? `Selected range ${start}–${end} · UTF-16 code units`
    : 'No passage selected · the collaborator may inspect the project with read-only tools.';
}

function runStatusCopy(state: CollaborationState): string | null {
  switch (state.run.status) {
    case 'idle':
      return null;
    case 'working':
      return state.run.cancellationRequested ? 'Canceling request…' : 'Working on your request…';
    case 'completed':
      return 'Request completed.';
    case 'cancelled':
      return 'Request canceled. No partial result was saved.';
    case 'failed':
      return state.run.retryable
        ? 'The request could not be completed. Your project content is unchanged; try again.'
        : 'The request is unavailable right now. Your project content is unchanged.';
  }
}

export function CollaborationPane({
  artifact,
  onCancel,
  onCitationNavigate,
  onInstructionChange,
  onRun,
  state,
}: CollaborationPaneProps) {
  const active = isSavedActiveArtifact(artifact);
  const working = state.run.status === 'working';
  const statusCopy = runStatusCopy(state);

  return (
    <div className="collaboration-pane">
      <section aria-labelledby="collaboration-context-title" className="collaboration-context">
        <p>Active context</p>
        <h3 id="collaboration-context-title">
          {artifact.status === 'ready' || artifact.status === 'too-large'
            ? artifact.artifact.title
            : 'No artifact selected'}
        </h3>
        <p>{contextCopy(artifact)}</p>
      </section>

      <form
        className="collaboration-composer"
        onSubmit={(event) => {
          event.preventDefault();
          onRun();
        }}
      >
        <label htmlFor="collaboration-instruction">Ask about this writing project</label>
        <textarea
          disabled={working}
          id="collaboration-instruction"
          maxLength={MAX_COLLABORATION_INSTRUCTION_CHARACTERS}
          onChange={(event) => onInstructionChange(event.currentTarget.value)}
          placeholder="What should the collaborator investigate?"
          rows={6}
          value={state.instruction}
        />
        <div className="collaboration-composer__actions">
          <small>Requests can read project artifacts but cannot change manuscript text.</small>
          {working ? (
            <button disabled={state.run.cancellationRequested} onClick={onCancel} type="button">
              {state.run.cancellationRequested ? 'Canceling…' : 'Cancel'}
            </button>
          ) : (
            <button disabled={!active || !canStartCollaborationRun(state)} type="submit">
              Run
            </button>
          )}
        </div>
      </form>

      {statusCopy === null ? null : (
        <p
          aria-live="polite"
          className="collaboration-pane__status"
          role={state.run.status === 'failed' ? 'alert' : 'status'}
        >
          {statusCopy}
        </p>
      )}

      {state.lastCompleted === undefined ? null : (
        <article className="collaboration-result">
          <header>
            <p>Completed result</p>
            <h3>{state.lastCompleted.instruction}</h3>
          </header>
          <div className="collaboration-result__answer">{state.lastCompleted.value.text}</div>
          {state.lastCompleted.value.citations.length === 0 ? null : (
            <section aria-labelledby="collaboration-citations-title">
              <h4 id="collaboration-citations-title">Citations</h4>
              <ol className="collaboration-citations">
                {state.lastCompleted.value.citations.map((citation) => (
                  <li
                    key={`${citation.artifactId}:${citation.versionId}:${citation.range?.start ?? 'all'}:${citation.range?.end ?? 'all'}`}
                  >
                    <button
                      disabled={!canSwitchArtifact(artifact)}
                      onClick={() => onCitationNavigate(citation)}
                      type="button"
                    >
                      <strong>{citation.artifactTitle}</strong>
                      <span>
                        {citation.range === null
                          ? 'Whole artifact'
                          : `Range ${citation.range.start}–${citation.range.end}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
