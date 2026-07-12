import {
  ArtifactIdSchema,
  ArtifactVersionIdSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import type {
  ProjectObservedRelativePath,
  ProjectReconciliationIssue,
  ProjectReconciliationResult,
} from '../src/contracts.js';
import { nodeProjectStoreDependencies, type ProjectStoreDependencies } from '../src/testing.js';

describe('reconciliation foundation contracts', () => {
  it('keeps public review results bounded to stable IDs and safe relative paths', () => {
    const artifactId = ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-0c1d2e3f4a5b');
    const path = 'imports/notes.txt' as ProjectObservedRelativePath;
    const issue: ProjectReconciliationIssue = {
      code: 'plain-text-requires-import',
      artifactIds: [artifactId],
      relativePaths: [path],
    };
    const result: ProjectReconciliationResult = {
      status: 'needs-review',
      changes: [],
      issues: [issue],
    };

    expect(result).toEqual({ status: 'needs-review', changes: [], issues: [issue] });
    expect(JSON.stringify(result)).not.toContain('/Users/');
    expect(JSON.stringify(result)).not.toContain('content');
    expect(JSON.stringify(result)).not.toContain('error');
  });

  it('provides production factories and supports deterministic testing replacements', () => {
    expect(
      TimestampSchema.safeParse(nodeProjectStoreDependencies.reconciliation.now()).success,
    ).toBe(true);
    expect(
      ArtifactIdSchema.safeParse(nodeProjectStoreDependencies.reconciliation.createArtifactId())
        .success,
    ).toBe(true);
    expect(
      ArtifactVersionIdSchema.safeParse(
        nodeProjectStoreDependencies.reconciliation.createArtifactVersionId(),
      ).success,
    ).toBe(true);

    const now = TimestampSchema.parse('2026-07-12T02:30:00.000Z');
    const artifactId = ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-0c1d2e3f4a5b');
    const versionId = ArtifactVersionIdSchema.parse(
      'artifactVersion_018f2a4b-3c5d-7e6f-8a9b-0c1d2e3f4a5c',
    );
    const dependencies: ProjectStoreDependencies = {
      ...nodeProjectStoreDependencies,
      reconciliation: {
        now: () => now,
        createArtifactId: () => artifactId,
        createArtifactVersionId: () => versionId,
      },
    };

    expect(dependencies.reconciliation.now()).toBe(now);
    expect(dependencies.reconciliation.createArtifactId()).toBe(artifactId);
    expect(dependencies.reconciliation.createArtifactVersionId()).toBe(versionId);
  });
});
