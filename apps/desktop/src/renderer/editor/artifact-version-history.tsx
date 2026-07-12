import React from 'react';

import type { ArtifactVersionSummary } from '../../contracts/artifact-history.js';
import type { ArtifactHistoryController } from '../state/artifact-history-controller.js';
import type { ArtifactHistoryState } from '../state/artifact-history-state.js';
import type { ArtifactWorkspaceState } from '../state/artifact-state.js';

export interface ArtifactVersionHistoryProps {
  readonly controller: ArtifactHistoryController;
  readonly history: ArtifactHistoryState;
  readonly state: Extract<ArtifactWorkspaceState, { status: 'ready' }>;
}

function sourceLabel(source: ArtifactVersionSummary['source']): string {
  switch (source.type) {
    case 'import':
      return 'Imported';
    case 'writer-edit':
      return 'Saved edit';
    case 'autosave':
      return 'Autosave';
    case 'recovery':
      return 'Recovered edit';
    case 'proposal-acceptance':
      return 'Accepted proposal';
    case 'restore':
      return `Restored version ${source.sourceOrdinal}`;
    case 'undo':
      return `Undo of version ${source.sourceOrdinal}`;
  }
}

function statusCopy(history: ArtifactHistoryState): { alert: boolean; text: string } | null {
  if (history.status === 'loading') return { alert: false, text: 'Loading version history…' };
  if (history.status === 'failed') {
    return {
      alert: true,
      text: 'Version history is unavailable. Close and reopen the project, then try again.',
    };
  }
  if (history.status !== 'ready') return null;
  if (history.restore.status === 'restoring')
    return { alert: false, text: 'Restoring the selected version…' };
  if (history.restore.status === 'restored') return { alert: false, text: history.restore.message };
  if (history.restore.status === 'failed') {
    if (history.restore.reason === 'REFRESH_FAILED') {
      return {
        alert: true,
        text: 'The version was restored, but Work could not refresh. Reopen the project to load the current artifact.',
      };
    }
    return {
      alert: true,
      text: history.restore.retryable
        ? 'The version could not be restored. Your artifact is unchanged; try again.'
        : 'The version could not be restored. Reopen the project before trying again.',
    };
  }
  return null;
}

export function ArtifactVersionHistory({
  controller,
  history,
  state,
}: ArtifactVersionHistoryProps) {
  const restoring = history.status === 'ready' && history.restore.status === 'restoring';
  const canRestore =
    state.pendingSelection === undefined &&
    state.artifact.availability === 'present' &&
    state.artifact.projectState === 'ready' &&
    state.save.status === 'saved' &&
    !restoring;
  const status = statusCopy(history);

  return (
    <details
      className="artifact-history"
      onToggle={(event) => {
        if (
          event.currentTarget.open &&
          (history.status === 'idle' || history.status === 'failed')
        ) {
          void controller.load();
        }
      }}
    >
      <summary>Version history</summary>
      <div aria-busy={history.status === 'loading' || restoring} className="artifact-history__body">
        <p>
          Restoring creates a new current version. Every existing version remains in project
          history.
        </p>
        {status === null ? null : (
          <p
            aria-live="polite"
            className="artifact-history__status"
            role={status.alert ? 'alert' : 'status'}
          >
            {status.text}
          </p>
        )}
        {history.status !== 'ready' ? null : (
          <>
            {history.truncated ? (
              <p className="artifact-history__status">Showing the 1,000 newest versions.</p>
            ) : null}
            <ol className="artifact-history__list">
              {history.versions.map((version) => (
                <li key={version.versionId}>
                  <div>
                    <strong>Version {version.ordinal}</strong>
                    <span>{sourceLabel(version.source)}</span>
                    <time dateTime={version.createdAt}>
                      {new Date(version.createdAt).toLocaleString()}
                    </time>
                  </div>
                  {version.current ? (
                    <span className="artifact-history__current">Current</span>
                  ) : (
                    <button
                      disabled={!canRestore}
                      onClick={() => void controller.restore(version.versionId)}
                      type="button"
                    >
                      Restore version {version.ordinal} as current
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </details>
  );
}
