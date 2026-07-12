import {
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  groupProjectArtifacts,
  preferredArtifact,
} from '../../../src/renderer/state/project-navigator-state.js';

const artifacts = [
  {
    artifactId: createArtifactId(),
    artifactType: BUILTIN_ARTIFACT_TYPES.outline,
    availability: 'present' as const,
    title: 'Road map',
  },
  {
    artifactId: createArtifactId(),
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    availability: 'present' as const,
    title: 'Chapter two',
  },
  {
    artifactId: createArtifactId(),
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    availability: 'missing' as const,
    title: 'Chapter one',
  },
];

describe('project navigator helpers', () => {
  it('groups and sorts existing artifact types deterministically', () => {
    expect(groupProjectArtifacts(artifacts, '')).toMatchObject([
      { artifacts: [{ title: 'Chapter one' }, { title: 'Chapter two' }], label: 'Manuscript' },
      { artifacts: [{ title: 'Road map' }], label: 'Outline' },
    ]);
    expect(preferredArtifact(artifacts)?.artifactType.key).toBe('manuscript');
  });

  it('filters only by title without changing the source inventory', () => {
    expect(groupProjectArtifacts(artifacts, ' TWO ')).toMatchObject([
      { artifacts: [{ title: 'Chapter two' }] },
    ]);
    expect(artifacts).toHaveLength(3);
    expect(createProjectId()).toBeTruthy();
  });
});
