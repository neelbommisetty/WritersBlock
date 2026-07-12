import {
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ArtifactWorkspace } from '../../../src/renderer/editor/artifact-workspace.js';
import { SelectionContext } from '../../../src/renderer/editor/selection-context.js';

const ready = {
  artifact: {
    artifactId: createArtifactId(),
    artifactType: BUILTIN_ARTIFACT_TYPES.outline,
    availability: 'present' as const,
    content: '# Outline',
    projectId: createProjectId(),
    projectState: 'ready' as const,
    status: 'ready' as const,
    title: 'Story outline',
    versionId: createArtifactVersionId(),
  },
  draft: '# Outline',
  save: { status: 'saved' as const },
  selection: { end: 9, start: 2, text: 'Outline', unit: 'utf16-code-unit' as const },
  status: 'ready' as const,
};

describe('artifact workspace presentation', () => {
  it('renders generic artifact identity, save state, and shared selection', () => {
    const work = renderToStaticMarkup(<ArtifactWorkspace dispatch={vi.fn()} state={ready} />);
    const collaboration = renderToStaticMarkup(<SelectionContext state={ready} />);
    expect(work).toContain('Story outline Markdown');
    expect(work).toContain('Outline');
    expect(work).toContain('Saved');
    expect(collaboration).toContain('Current artifact');
    expect(collaboration).toContain('Selected passage: “Outline”');
  });

  it('disables a missing or conflicted artifact honestly', () => {
    for (const artifact of [
      { ...ready.artifact, availability: 'missing' as const },
      { ...ready.artifact, projectState: 'needs-review' as const },
    ]) {
      const markup = renderToStaticMarkup(
        <ArtifactWorkspace dispatch={vi.fn()} state={{ ...ready, artifact }} />,
      );
      expect(markup).toContain('<textarea');
      expect(markup).toContain(' disabled=""');
      expect(markup).toMatch(/read-only|review/iu);
    }
  });

  it('locks editing and saving while a durable version restore is active', () => {
    const markup = renderToStaticMarkup(
      <ArtifactWorkspace
        dispatch={vi.fn()}
        history={{
          artifactId: ready.artifact.artifactId,
          currentVersionId: ready.artifact.versionId,
          projectId: ready.artifact.projectId,
          restore: {
            requestToken: 1,
            sourceVersionId: createArtifactVersionId(),
            status: 'restoring',
          },
          status: 'ready',
          truncated: false,
          versions: [],
        }}
        historyController={{ clear: vi.fn(), load: vi.fn(), restore: vi.fn() }}
        state={ready}
      />,
    );

    expect(markup).toContain('<textarea');
    expect(markup).toContain(' disabled=""');
    expect(markup).toContain('Restoring the selected version');
  });
});
