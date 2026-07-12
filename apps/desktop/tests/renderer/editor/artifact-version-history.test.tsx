import {
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ArtifactVersionHistory } from '../../../src/renderer/editor/artifact-version-history.js';

describe('artifact version history', () => {
  it('renders semantic newest-first metadata and one whole-version restore action', () => {
    const projectId = createProjectId();
    const artifactId = createArtifactId();
    const currentVersionId = createArtifactVersionId();
    const sourceVersionId = createArtifactVersionId();
    const markup = renderToStaticMarkup(
      <ArtifactVersionHistory
        controller={{ clear: vi.fn(), load: vi.fn(), restore: vi.fn() }}
        history={{
          artifactId,
          currentVersionId,
          projectId,
          restore: {
            message: 'Version 1 restored as new version 3.',
            status: 'restored',
          },
          status: 'ready',
          truncated: false,
          versions: [
            {
              createdAt: TimestampSchema.parse('2026-07-12T21:00:00.000Z'),
              current: true,
              ordinal: 2,
              source: { type: 'writer-edit' },
              versionId: currentVersionId,
            },
            {
              createdAt: TimestampSchema.parse('2026-07-12T20:00:00.000Z'),
              current: false,
              ordinal: 1,
              source: { type: 'proposal-acceptance' },
              versionId: sourceVersionId,
            },
          ],
        }}
        state={{
          artifact: {
            artifactId,
            artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
            availability: 'present',
            content: 'Current',
            projectId,
            projectState: 'ready',
            status: 'ready',
            title: 'Opening',
            versionId: currentVersionId,
          },
          draft: 'Current',
          save: { status: 'saved' },
          selection: { end: 0, start: 0, text: '', unit: 'utf16-code-unit' },
          status: 'ready',
        }}
      />,
    );

    expect(markup).toContain('<details class="artifact-history">');
    expect(markup).toContain('<summary>Version history</summary>');
    expect(markup).toContain('<time dateTime="2026-07-12T21:00:00.000Z">');
    expect(markup).toContain('Accepted proposal');
    expect(markup).toContain('Restore version 1 as current');
    expect(markup).toContain('Version 1 restored as new version 3.');
    expect(markup).not.toContain('Restore version 2 as current');
  });
});
