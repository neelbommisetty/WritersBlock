import {
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  ListProjectArtifactsResultSchema,
  ReadArtifactResultSchema,
  SaveArtifactRequestSchema,
} from '../../src/contracts/artifact-workspace.js';

describe('artifact workspace contracts', () => {
  it('accepts a content-free custom-typed inventory and rejects paths or content', () => {
    const value = {
      artifacts: [
        {
          artifactId: createArtifactId(),
          artifactType: { key: 'scene-notes', label: 'Scene notes' },
          availability: 'present',
          title: 'Arrival',
        },
      ],
      projectId: createProjectId(),
      projectState: 'ready',
      status: 'ready',
    } as const;
    const result = { ok: true, requestId: crypto.randomUUID(), value } as const;

    expect(ListProjectArtifactsResultSchema.parse(result)).toEqual(result);
    expect(
      ListProjectArtifactsResultSchema.safeParse({
        ...result,
        value: { ...value, artifacts: [{ ...value.artifacts[0], relativePath: 'secret.md' }] },
      }).success,
    ).toBe(false);
    expect(
      ListProjectArtifactsResultSchema.safeParse({
        ...result,
        value: { ...value, artifacts: [{ ...value.artifacts[0], content: 'private prose' }] },
      }).success,
    ).toBe(false);
  });

  it('accepts a selected artifact snapshot with type and strict identity', () => {
    const result = {
      ok: true,
      requestId: crypto.randomUUID(),
      value: {
        artifactId: createArtifactId(),
        artifactType: BUILTIN_ARTIFACT_TYPES.outline,
        availability: 'missing',
        content: '# Outline',
        projectId: createProjectId(),
        projectState: 'needs-review',
        status: 'ready',
        title: 'Outline',
        versionId: createArtifactVersionId(),
      },
    } as const;

    expect(ReadArtifactResultSchema.parse(result)).toEqual(result);
  });

  it('keeps save input to identity, expected base, and bounded content', () => {
    const request = {
      artifactId: createArtifactId(),
      baseVersionId: createArtifactVersionId(),
      content: '# Outline',
      projectId: createProjectId(),
      protocolVersion: 1,
      requestId: crypto.randomUUID(),
    } as const;

    expect(SaveArtifactRequestSchema.parse(request)).toEqual(request);
    expect(
      SaveArtifactRequestSchema.safeParse({ ...request, path: '/private/file.md' }).success,
    ).toBe(false);
  });
});
