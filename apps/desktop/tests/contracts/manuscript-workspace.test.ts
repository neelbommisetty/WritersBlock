import {
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  ActiveManuscriptResultSchema,
  MAX_RENDERER_MANUSCRIPT_CHARACTERS,
  SaveActiveManuscriptRequestSchema,
  SaveActiveManuscriptResultSchema,
} from '../../src/contracts/manuscript-workspace.js';

describe('manuscript workspace contracts', () => {
  it('accepts one bounded renderer-safe manuscript snapshot', () => {
    const requestId = crypto.randomUUID();
    expect(
      ActiveManuscriptResultSchema.parse({
        ok: true,
        requestId,
        value: {
          artifactId: createArtifactId(),
          availability: 'present',
          content: '# Chapter\n\nA **strong** opening.',
          projectId: createProjectId(),
          projectState: 'ready',
          status: 'ready',
          title: 'Chapter',
          versionId: createArtifactVersionId(),
        },
      }),
    ).toMatchObject({ ok: true, requestId });
  });

  it('rejects oversized content and privileged metadata', () => {
    const base = {
      artifactId: createArtifactId(),
      availability: 'present',
      projectId: createProjectId(),
      projectState: 'ready',
      status: 'ready',
      title: 'Chapter',
      versionId: createArtifactVersionId(),
    } as const;
    expect(
      ActiveManuscriptResultSchema.safeParse({
        ok: true,
        requestId: crypto.randomUUID(),
        value: { ...base, content: 'x'.repeat(MAX_RENDERER_MANUSCRIPT_CHARACTERS + 1) },
      }).success,
    ).toBe(false);
    expect(
      ActiveManuscriptResultSchema.safeParse({
        ok: true,
        requestId: crypto.randomUUID(),
        value: { ...base, content: 'safe', localPath: '/private/manuscript.md' },
      }).success,
    ).toBe(false);
  });

  it('allows only bounded save identity and content across the renderer boundary', () => {
    const request = {
      artifactId: createArtifactId(),
      baseVersionId: createArtifactVersionId(),
      content: '# Revised',
      projectId: createProjectId(),
      protocolVersion: 1,
      requestId: crypto.randomUUID(),
    };
    expect(SaveActiveManuscriptRequestSchema.parse(request)).toEqual(request);
    expect(
      SaveActiveManuscriptRequestSchema.safeParse({
        ...request,
        contentHash: 'sha256:private',
        localPath: '/private/manuscript.md',
      }).success,
    ).toBe(false);

    expect(
      SaveActiveManuscriptResultSchema.parse({
        ok: true,
        requestId: request.requestId,
        value: {
          artifactId: request.artifactId,
          projectId: request.projectId,
          savedAt: '2026-07-12T05:01:00.000Z',
          status: 'saved',
          versionId: createArtifactVersionId(),
        },
      }),
    ).toMatchObject({ ok: true, requestId: request.requestId });
  });
});
