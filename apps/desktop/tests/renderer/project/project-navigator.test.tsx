import {
  BUILTIN_ARTIFACT_TYPES,
  ProjectIdSchema,
  TimestampSchema,
  createArtifactId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ProjectSummarySchema } from '../../../src/contracts/project-onboarding.js';
import { ProjectNavigator } from '../../../src/renderer/project/project-navigator.js';

const projectId = createProjectId();
const selectedId = createArtifactId();
const project = ProjectSummarySchema.parse({
  artifactCount: 2,
  description: 'A revision project.',
  id: projectId,
  missingArtifactCount: 1,
  name: 'Northbound',
  reconciliationStatus: 'clean',
  startupStatus: 'normal',
  updatedAt: TimestampSchema.parse('2026-07-12T20:00:00.000Z'),
});
const inventory = {
  artifacts: [
    {
      artifactId: selectedId,
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      availability: 'present' as const,
      title: 'Opening',
    },
    {
      artifactId: createArtifactId(),
      artifactType: BUILTIN_ARTIFACT_TYPES.outline,
      availability: 'missing' as const,
      title: 'Outline',
    },
  ],
  filter: '',
  projectId: ProjectIdSchema.parse(projectId),
  projectState: 'ready' as const,
  requestToken: 1,
  status: 'ready' as const,
};
const artifactState = {
  artifact: {
    ...inventory.artifacts[0],
    content: '# Opening',
    projectId,
    projectState: 'ready' as const,
    status: 'ready' as const,
    versionId: `artifactVersion_0191e26a-32c4-7c91-9b57-6c1a2b3c4d5e` as never,
  },
  draft: '# Opening',
  save: { status: 'saved' as const },
  selection: { end: 0, start: 0, text: '', unit: 'utf16-code-unit' as const },
  status: 'ready' as const,
};

describe('project navigator', () => {
  it('renders grouped accessible selection and missing state without content previews', () => {
    const markup = renderToStaticMarkup(
      <ProjectNavigator
        artifactDispatch={vi.fn()}
        artifactState={artifactState}
        dispatch={vi.fn()}
        onRetry={vi.fn()}
        project={project}
        state={inventory}
      />,
    );
    expect(markup).toContain('Filter artifacts by title');
    expect(markup).toContain('Manuscript');
    expect(markup).toContain('Outline');
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain('Missing');
    expect(markup).not.toContain('# Opening');
  });

  it('shows distinct empty and filtered-empty states', () => {
    const empty = renderToStaticMarkup(
      <ProjectNavigator
        artifactDispatch={vi.fn()}
        artifactState={{ status: 'idle' }}
        dispatch={vi.fn()}
        onRetry={vi.fn()}
        project={project}
        state={{ ...inventory, artifacts: [] }}
      />,
    );
    const filtered = renderToStaticMarkup(
      <ProjectNavigator
        artifactDispatch={vi.fn()}
        artifactState={artifactState}
        dispatch={vi.fn()}
        onRetry={vi.fn()}
        project={project}
        state={{ ...inventory, filter: 'not present' }}
      />,
    );
    expect(empty).toContain('no active artifacts');
    expect(filtered).toContain('No artifact titles match');
  });
});
