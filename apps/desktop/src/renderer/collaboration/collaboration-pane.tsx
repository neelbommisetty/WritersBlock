import React from 'react';

import {
  MAX_COLLABORATION_INSTRUCTION_CHARACTERS,
  type CollaborationCitation,
  type CollaborationMode,
} from '../../contracts/collaboration.js';
import { canSwitchArtifact, type ArtifactWorkspaceState } from '../state/artifact-state.js';
import { canStartCollaborationRun, type CollaborationState } from '../state/collaboration-state.js';

export interface CollaborationPaneProps {
  readonly artifact: ArtifactWorkspaceState;
  readonly onCancel: () => void;
  readonly onCitationNavigate: (citation: CollaborationCitation) => void;
  readonly onDecideProposal?: (action: 'accept' | 'reject') => void;
  readonly onDismissStaleProposal?: () => void;
  readonly onInstructionChange: (instruction: string) => void;
  readonly onModeChange: (mode: CollaborationMode) => void;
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

function contextCopy(artifact: ArtifactWorkspaceState, mode: CollaborationMode): string {
  if (!isSavedActiveArtifact(artifact)) {
    return 'Open and save an available artifact before running a request.';
  }
  const { end, start } = artifact.selection;
  if (mode === 'revise' && end <= start) {
    return 'Select a saved passage in Work before requesting a revision.';
  }
  return end > start
    ? `Selected range ${start}–${end} · UTF-16 code units`
    : 'No passage selected · the collaborator may inspect the project with read-only tools.';
}

function modeLabel(mode: CollaborationMode): string {
  if (mode === 'ask') return 'Ask';
  return mode === 'review' ? 'Review' : 'Revise';
}

function completedLabel(mode: CollaborationMode): string {
  if (mode === 'ask') return 'Answer';
  return mode === 'review' ? 'Review findings' : 'Revision proposal';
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
  onDecideProposal,
  onDismissStaleProposal,
  onInstructionChange,
  onModeChange,
  onRun,
  state,
}: CollaborationPaneProps) {
  const active = isSavedActiveArtifact(artifact);
  const hasSelectedRange =
    artifact.status === 'ready' && artifact.selection.end > artifact.selection.start;
  const working = state.run.status === 'working';
  const statusCopy = runStatusCopy(state);
  const completed = state.lastCompleted;
  const proposal = completed?.value.kind === 'proposal' ? completed.value.proposal : undefined;
  const decision = state.decision ?? { status: 'idle' as const };
  const acceptedNeedsRefresh =
    decision.status === 'failed' &&
    decision.action === 'accept' &&
    decision.reason === 'REFRESH_FAILED';
  const accepted =
    (decision.status === 'decided' && decision.action === 'accept') || acceptedNeedsRefresh;
  const rejected = decision.status === 'decided' && decision.action === 'reject';
  const serverConfirmedStale = decision.status === 'failed' && decision.reason === 'STALE_PROPOSAL';
  const proposalIsStale =
    proposal !== undefined &&
    !accepted &&
    (serverConfirmedStale ||
      proposal.status === 'stale' ||
      (artifact.status === 'ready' &&
        artifact.artifact.artifactId === proposal.artifactId &&
        artifact.artifact.versionId !== proposal.baseVersionId));
  const proposalIsCurrent =
    proposal !== undefined &&
    !proposalIsStale &&
    active &&
    artifact.artifact.artifactId === proposal.artifactId &&
    artifact.artifact.versionId === proposal.baseVersionId;
  const deciding = decision.status === 'deciding';
  const proposalStatusCopy = accepted
    ? 'Accepted proposal'
    : rejected
      ? 'Rejected proposal'
      : proposalIsStale
        ? 'Stale proposal'
        : 'Proposed revision';
  const proposalNoteCopy = accepted
    ? acceptedNeedsRefresh
      ? 'This whole proposal was accepted, but Work still needs to refresh its current version.'
      : 'This whole proposal is now the current immutable artifact version.'
    : rejected
      ? 'The manuscript is unchanged because this whole proposal was rejected.'
      : proposalIsStale
        ? 'This proposal targets an older version and cannot be accepted. Dismiss it, or return to Work, select the current passage, and run Revise again. WritersBlock will not rebase or force-accept it.'
        : 'The manuscript is unchanged until you accept this whole proposal.';
  const decisionStatusCopy =
    decision.status === 'deciding'
      ? `${decision.action === 'accept' ? 'Accepting' : 'Rejecting'} proposal…`
      : decision.status === 'decided'
        ? decision.action === 'accept'
          ? 'Proposal accepted. The active artifact is refreshed.'
          : 'Proposal rejected. The manuscript is unchanged.'
        : decision.status === 'failed'
          ? decision.reason === 'REFRESH_FAILED'
            ? 'Proposal accepted, but Work could not refresh. Choose Accept all to retry the refresh.'
            : decision.reason === 'STALE_PROPOSAL'
              ? 'This proposal is stale. Create a fresh proposal before accepting it.'
              : 'The proposal decision could not be completed. The manuscript is unchanged.'
          : null;

  return (
    <div className="collaboration-pane">
      <section aria-labelledby="collaboration-context-title" className="collaboration-context">
        <p>Active context</p>
        <h3 id="collaboration-context-title">
          {artifact.status === 'ready' || artifact.status === 'too-large'
            ? artifact.artifact.title
            : 'No artifact selected'}
        </h3>
        <p>{contextCopy(artifact, state.mode)}</p>
      </section>

      <form
        className="collaboration-composer"
        onSubmit={(event) => {
          event.preventDefault();
          onRun();
        }}
      >
        <fieldset className="collaboration-mode" disabled={working}>
          <legend>Request type</legend>
          <div className="collaboration-mode__choices">
            <label>
              <input
                checked={state.mode === 'ask'}
                name="collaboration-mode"
                onChange={() => onModeChange('ask')}
                type="radio"
                value="ask"
              />
              <span>
                <strong>Ask</strong>
                <small>Answer a question using project evidence.</small>
              </span>
            </label>
            <label>
              <input
                checked={state.mode === 'revise'}
                name="collaboration-mode"
                onChange={() => onModeChange('revise')}
                type="radio"
                value="revise"
              />
              <span>
                <strong>Revise</strong>
                <small>Propose one replacement for the selected passage.</small>
              </span>
            </label>
            <label>
              <input
                checked={state.mode === 'review'}
                name="collaboration-mode"
                onChange={() => onModeChange('review')}
                type="radio"
                value="review"
              />
              <span>
                <strong>Review</strong>
                <small>Return prioritized findings and next actions.</small>
              </span>
            </label>
          </div>
        </fieldset>
        <label htmlFor="collaboration-instruction">
          {state.mode === 'ask'
            ? 'Ask about this writing project'
            : state.mode === 'review'
              ? 'Request a focused writing review'
              : 'Describe the change for this selected passage'}
        </label>
        <textarea
          disabled={working}
          id="collaboration-instruction"
          maxLength={MAX_COLLABORATION_INSTRUCTION_CHARACTERS}
          onChange={(event) => onInstructionChange(event.currentTarget.value)}
          placeholder={
            state.mode === 'ask'
              ? 'What should the collaborator investigate?'
              : state.mode === 'review'
                ? 'What should the collaborator review? Name the passage or concern.'
                : 'How should this selected passage change?'
          }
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
            <button
              disabled={
                !active ||
                !canStartCollaborationRun(state) ||
                (state.mode === 'revise' && !hasSelectedRange)
              }
              type="submit"
            >
              {modeLabel(state.mode)}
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

      {completed === undefined ? null : (
        <article className="collaboration-result">
          <header>
            <p>{completedLabel(completed.mode)}</p>
            <h3>{completed.instruction}</h3>
          </header>
          {proposal === undefined ? (
            <div className="collaboration-result__answer">{completed.value.text}</div>
          ) : (
            <section className="collaboration-proposal" aria-label="Immutable revision proposal">
              <div className="collaboration-proposal__status" role="status">
                {proposalStatusCopy}
              </div>
              <div className="collaboration-proposal__comparison">
                <div>
                  <h4>Original selection</h4>
                  <pre>{proposal.originalText}</pre>
                </div>
                <div>
                  <h4>Proposed replacement</h4>
                  <pre>{proposal.replacementMarkdown}</pre>
                </div>
              </div>
              <div>
                <h4>Requested change</h4>
                <p>{completed.instruction}</p>
              </div>
              <div>
                <h4>Rationale</h4>
                <p>{proposal.rationale}</p>
              </div>
              <div>
                <h4>Uncertainty</h4>
                <p>{proposal.uncertainty ?? 'None recorded.'}</p>
              </div>
              <p className="collaboration-proposal__note">{proposalNoteCopy}</p>
              {proposalIsStale ? (
                <button
                  className="collaboration-proposal__dismiss"
                  onClick={onDismissStaleProposal}
                  type="button"
                >
                  Dismiss stale proposal
                </button>
              ) : null}
              {decision.status === 'decided' || proposalIsStale ? null : (
                <fieldset
                  aria-busy={deciding}
                  className="collaboration-proposal__decision"
                  disabled={deciding}
                >
                  <legend>Proposal decision</legend>
                  <button
                    disabled={!proposalIsCurrent || deciding || acceptedNeedsRefresh}
                    onClick={() => onDecideProposal?.('reject')}
                    type="button"
                  >
                    {deciding && decision.action === 'reject' ? 'Rejecting…' : 'Reject all'}
                  </button>
                  <button
                    className="collaboration-proposal__accept"
                    disabled={!proposalIsCurrent || deciding}
                    onClick={() => onDecideProposal?.('accept')}
                    type="button"
                  >
                    {deciding && decision.action === 'accept' ? 'Accepting…' : 'Accept all'}
                  </button>
                </fieldset>
              )}
              {decisionStatusCopy === null ? null : (
                <p
                  aria-live="polite"
                  className="collaboration-proposal__decision-status"
                  role={decision.status === 'failed' ? 'alert' : 'status'}
                >
                  {decisionStatusCopy}
                </p>
              )}
            </section>
          )}
          {completed.value.citations.length === 0 ? null : (
            <section aria-labelledby="collaboration-citations-title">
              <h4 id="collaboration-citations-title">Citations</h4>
              <ol className="collaboration-citations">
                {completed.value.citations.map((citation) => (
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
