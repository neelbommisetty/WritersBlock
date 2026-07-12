import React, { type ReactNode } from 'react';

import type { WorkspaceSpace } from '../state/workspace-state.js';

const SPACE_DETAILS = {
  collaboration: {
    eyebrow: 'Space 03',
    emptyCopy: 'Sharing and review are not connected in this build.',
    emptyTitle: 'Collaboration is quiet for now',
    label: 'Collaboration',
    summary: 'A future room for trusted readers and revision notes.',
  },
  project: {
    eyebrow: 'Space 01',
    emptyCopy: 'Create and open project work arrives in the next product slice.',
    emptyTitle: 'No writing projects yet',
    label: 'Project',
    summary: 'The durable home for a manuscript, its sources, and its revision history.',
  },
  work: {
    eyebrow: 'Space 02',
    emptyCopy: 'The drafting desk will open when a writing project can be selected.',
    emptyTitle: 'The desk is waiting for a project',
    label: 'Work',
    summary: 'A focused drafting surface for the revision in front of you.',
  },
} as const satisfies Record<
  WorkspaceSpace,
  {
    eyebrow: string;
    emptyCopy: string;
    emptyTitle: string;
    label: string;
    summary: string;
  }
>;

const SPACES = ['project', 'work', 'collaboration'] as const satisfies readonly WorkspaceSpace[];

export interface ShellHealthPresentation {
  readonly label: string;
  readonly onRetry?: () => void;
  readonly tone: 'checking' | 'closing' | 'connected' | 'unavailable';
}

export interface ThreeSpaceShellProps {
  readonly collaborationContent?: ReactNode;
  readonly health: ShellHealthPresentation;
  readonly onSelectSpace: (space: WorkspaceSpace) => void;
  readonly projectContent?: ReactNode;
  readonly selectedSpace: WorkspaceSpace;
  readonly workContent?: ReactNode;
}

export function ThreeSpaceShell({
  collaborationContent,
  health,
  onSelectSpace,
  projectContent,
  selectedSpace,
  workContent,
}: ThreeSpaceShellProps) {
  const contentBySpace: Partial<Record<WorkspaceSpace, ReactNode>> = {
    collaboration: collaborationContent,
    project: projectContent,
    work: workContent,
  };
  return (
    <div className="manuscript-shell">
      <header className="manuscript-shell__masthead">
        <div>
          <p className="manuscript-shell__kicker">Revision workspace</p>
          <h1>WritersBlock</h1>
        </div>
        <p className="manuscript-shell__folio" aria-label="Application edition">
          Local edition
          <span aria-hidden="true"> / </span>
          001
        </p>
      </header>

      <aside className="manuscript-shell__rail">
        <p className="manuscript-shell__rail-note">
          Three rooms. One manuscript at a time. Nothing leaves this desk unless you ask.
        </p>
        <nav aria-label="Workspace spaces">
          <ol className="space-index">
            {SPACES.map((space, index) => {
              const detail = SPACE_DETAILS[space];
              const selected = space === selectedSpace;
              return (
                <li key={space}>
                  <button
                    aria-controls={`workspace-space-${space}`}
                    aria-pressed={selected}
                    className="space-index__button"
                    onClick={() => onSelectSpace(space)}
                    type="button"
                  >
                    <span className="space-index__number" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>
                      <strong>{detail.label}</strong>
                      <small>{detail.summary}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="desktop-health" data-tone={health.tone} role="status">
          <span className="desktop-health__mark" aria-hidden="true" />
          <span>{health.label}</span>
          {health.onRetry === undefined ? null : (
            <button onClick={health.onRetry} type="button">
              Try again
            </button>
          )}
        </div>
      </aside>

      <main className="manuscript-shell__workspace">
        {SPACES.map((space) => {
          const detail = SPACE_DETAILS[space];
          const selected = space === selectedSpace;
          return (
            <section
              aria-labelledby={`workspace-space-${space}-title`}
              className="workspace-space"
              hidden={!selected}
              id={`workspace-space-${space}`}
              key={space}
            >
              <div className="workspace-space__heading">
                <p>{detail.eyebrow}</p>
                <h2 id={`workspace-space-${space}-title`}>{detail.label}</h2>
                <span aria-hidden="true" />
              </div>
              {contentBySpace[space] !== undefined ? (
                contentBySpace[space]
              ) : (
                <div className="workspace-space__empty">
                  <p className="workspace-space__proof-mark" aria-hidden="true">
                    ¶
                  </p>
                  <div>
                    <h3>{detail.emptyTitle}</h3>
                    <p>{detail.emptyCopy}</p>
                  </div>
                </div>
              )}
              <p className="workspace-space__footnote">{detail.summary}</p>
            </section>
          );
        })}
      </main>
    </div>
  );
}
