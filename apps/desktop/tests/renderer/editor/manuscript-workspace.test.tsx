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
  selection: { end: 9, start: 2, text: 'Opening', unit: 'utf16-code-unit' as const },
  status: 'ready' as const,
};

describe('manuscript workspace presentation', () => {
  it('renders an honest raw Markdown editor and temporary-draft boundary', () => {
    const markup = renderToStaticMarkup(<ManuscriptWorkspace dispatch={vi.fn()} state={ready} />);
    expect(markup).toContain('Opening Markdown');
    expect(markup).toContain('# Opening');
    expect(markup).toContain('Temporary draft');
    expect(markup).toContain('Saving immutable revisions arrives in the next slice.');
  });

  it('shows the current stable selection without claiming collaboration is active', () => {
    const markup = renderToStaticMarkup(<SelectionContext state={ready} />);
    expect(markup).toContain('Selected passage: “Opening”');
    expect(markup).toContain('Range 2–9');
    expect(markup).not.toMatch(/shared|sent|collaborator/iu);
  });
});
