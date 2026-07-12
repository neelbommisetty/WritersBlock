import {
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ManuscriptWorkspace } from '../../../src/renderer/editor/manuscript-workspace.js';
import { SelectionContext } from '../../../src/renderer/editor/selection-context.js';

const ready = {
  draft: '# Opening\n\nA paragraph.',
  manuscript: {
    artifactId: createArtifactId(),
    availability: 'present' as const,
    content: '# Opening\n\nA paragraph.',
    projectId: createProjectId(),
    projectState: 'ready' as const,
    status: 'ready' as const,
    title: 'Opening',
    versionId: createArtifactVersionId(),
  },
  requestToken: 1,
  save: { status: 'saved' as const },
  selection: { end: 9, start: 2, text: 'Opening', unit: 'utf16-code-unit' as const },
  status: 'ready' as const,
};

describe('manuscript workspace presentation', () => {
  it('renders a saved raw Markdown editor with an explicit disabled save action', () => {
    const markup = renderToStaticMarkup(<ManuscriptWorkspace dispatch={vi.fn()} state={ready} />);
    expect(markup).toContain('Opening Markdown');
    expect(markup).toContain('# Opening');
    expect(markup).toContain('Saved');
    expect(markup).toContain('Saving creates a durable manuscript version');
    expect(markup).toContain('<button disabled=""');
    expect(markup).toContain('>Save</button>');
  });

  it('shows dirty, saving, and conflict recovery states honestly', () => {
    const dirty = renderToStaticMarkup(
      <ManuscriptWorkspace
        dispatch={vi.fn()}
        state={{ ...ready, draft: 'Changed', save: { status: 'dirty' } }}
      />,
    );
    expect(dirty).toContain('Unsaved changes');
    expect(dirty).not.toContain('<button disabled=""');
    expect(dirty).toContain('>Save</button>');

    const saving = renderToStaticMarkup(
      <ManuscriptWorkspace
        dispatch={vi.fn()}
        state={{
          ...ready,
          draft: 'Changed',
          save: { requestToken: 2, status: 'saving', submittedDraft: 'Changed' },
        }}
      />,
    );
    expect(saving).toContain('Saving…');
    expect(saving).toContain('<button disabled=""');

    const conflict = renderToStaticMarkup(
      <ManuscriptWorkspace
        dispatch={vi.fn()}
        state={{
          ...ready,
          draft: 'Changed',
          save: {
            reason: 'STALE_VERSION',
            recoveryAction: 'reopen-project',
            status: 'failed',
          },
        }}
      />,
    );
    expect(conflict).toContain('role="alert"');
    expect(conflict).toContain('changed outside this draft');
    expect(conflict).toContain('>Reload saved version</button>');
  });

  it('disables editing and saving while a file is missing or needs review', () => {
    for (const manuscript of [
      { ...ready.manuscript, availability: 'missing' as const },
      { ...ready.manuscript, projectState: 'needs-review' as const },
    ]) {
      const markup = renderToStaticMarkup(
        <ManuscriptWorkspace dispatch={vi.fn()} state={{ ...ready, manuscript }} />,
      );
      expect(markup).toContain('<textarea');
      expect(markup).toContain(' disabled=""');
      expect(markup).toContain('<button disabled=""');
      expect(markup).toMatch(/reopen the project/iu);
    }
  });

  it('shows the current stable selection without claiming collaboration is active', () => {
    const markup = renderToStaticMarkup(<SelectionContext state={ready} />);
    expect(markup).toContain('Selected passage: “Opening”');
    expect(markup).toContain('Range 2–9');
    expect(markup).not.toMatch(/shared|sent|collaborator/iu);
  });
});
