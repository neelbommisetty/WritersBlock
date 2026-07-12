import { randomUUID } from 'node:crypto';

import {
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  ListArtifactVersionsRequestSchema,
  ListArtifactVersionsResultSchema,
  RestoreArtifactVersionRequestSchema,
} from '../../src/contracts/artifact-history.js';

describe('artifact history IPC contracts', () => {
  it('keeps list metadata bounded and renderer-safe', () => {
    const request = {
      artifactId: createArtifactId(),
      projectId: createProjectId(),
      protocolVersion: 1,
      requestId: randomUUID(),
    };
    expect(ListArtifactVersionsRequestSchema.parse(request)).toEqual(request);
    expect(
      ListArtifactVersionsResultSchema.safeParse({
        ok: true,
        requestId: request.requestId,
        value: {
          artifactId: request.artifactId,
          currentVersionId: createArtifactVersionId(),
          projectId: request.projectId,
          truncated: false,
          versions: [],
        },
      }).success,
    ).toBe(true);
    expect(
      ListArtifactVersionsRequestSchema.safeParse({ ...request, path: '/private' }).success,
    ).toBe(false);
  });

  it('requires expected-current authority and rejects renderer content', () => {
    const request = {
      artifactId: createArtifactId(),
      expectedCurrentVersionId: createArtifactVersionId(),
      projectId: createProjectId(),
      protocolVersion: 1,
      requestId: randomUUID(),
      sourceVersionId: createArtifactVersionId(),
    };
    expect(RestoreArtifactVersionRequestSchema.parse(request)).toEqual(request);
    for (const key of ['content', 'decisionId', 'resultVersionId', 'restoredAt']) {
      expect(
        RestoreArtifactVersionRequestSchema.safeParse({ ...request, [key]: 'forbidden' }).success,
      ).toBe(false);
    }
  });
});
