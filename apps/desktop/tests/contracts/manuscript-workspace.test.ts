import {
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  ActiveManuscriptResultSchema,
  MAX_RENDERER_MANUSCRIPT_CHARACTERS,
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
});
