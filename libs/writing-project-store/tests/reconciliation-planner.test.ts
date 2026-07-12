import {
  ArtifactIdSchema,
  ArtifactSchema,
  ArtifactVersionIdSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  hashContent,
  ProjectIdSchema,
  ProjectRelativeMarkdownPathSchema,
  ProjectSchema,
  TimestampSchema,
  type Artifact,
  type ArtifactVersion,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import type { ArtifactFileAvailability } from '../src/contracts.js';
import {
  planProjectFileReconciliation,
  validateProjectObservedPath,
  type ProjectFileScanResult,
} from '../src/testing.js';

const createdAt = TimestampSchema.parse('2026-07-12T03:00:00.000Z');
const project = ProjectSchema.parse({
  schemaVersion: 1,
  kind: 'project',
  id: ProjectIdSchema.parse('project_018f2a4b-3c5d-7e6f-8a9b-0c1d2e3f4000'),
  name: 'Reconciliation fixtures',
  description: null,
  createdAt,
  updatedAt: createdAt,
});

interface FixtureArtifact {
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
  readonly state: ArtifactFileAvailability;
}

function fixtureArtifact(
  sequence: number,
  relativePath: string,
  content: string,
  status: 'missing' | 'present' = 'present',
): FixtureArtifact {
  const suffix = sequence.toString(16).padStart(12, '0');
  const artifactId = ArtifactIdSchema.parse(`artifact_018f2a4b-3c5d-7e6f-8a9b-${suffix}`);
  const versionId = ArtifactVersionIdSchema.parse(
    `artifactVersion_018f2a4b-3c5d-7e6f-8a9b-${suffix}`,
  );
  const version = ArtifactVersionSchema.parse({
    schemaVersion: 1,
    kind: 'artifact-version',
    id: versionId,
    projectId: project.id,
    artifactId,
    ordinal: 1,
    parentVersionId: null,
    content,
    contentHash: hashContent(content),
    origin: { type: 'writer-edit' },
    createdAt,
  });
  const artifact = ArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'artifact',
    id: artifactId,
    projectId: project.id,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    title: relativePath,
    relativePath,
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: version.id,
    createdAt,
    updatedAt: createdAt,
  });
  return { artifact, version, state: { artifactId, status, changedAt: createdAt } };
}

function graph(fixtures: readonly FixtureArtifact[]): WritingProjectGraph {
  return {
    project,
    artifacts: fixtures.map((fixture) => fixture.artifact),
    artifactVersions: fixtures.map((fixture) => fixture.version),
    artifactRelations: [],
    conversations: [],
    messages: [],
    agentRuns: [],
    toolActivities: [],
    revisionProposals: [],
    decisions: [],
    projectMemories: [],
    evaluations: [],
  };
}

function file(relativePath: string, content: string) {
  const path = ProjectRelativeMarkdownPathSchema.parse(relativePath);
  const observedPath = validateProjectObservedPath(path);
  if (observedPath === undefined) throw new Error('Expected safe observed path');
  return {
    relativePath: path,
    observedPath,
    content,
    contentHash: hashContent(content),
    byteLength: Buffer.byteLength(content),
  };
}

function scan(...files: ReturnType<typeof file>[]): ProjectFileScanResult {
  return { markdownFiles: files, issues: [] };
}

function plan(fixtures: readonly FixtureArtifact[], result: ProjectFileScanResult) {
  return planProjectFileReconciliation({
    graph: graph(fixtures),
    fileStates: fixtures.map((fixture) => fixture.state),
    scan: result,
  });
}

describe('project file reconciliation planner', () => {
  it('classifies unchanged, reappeared, edited, and case-renamed files', () => {
    const unchanged = fixtureArtifact(1, 'chapters/one.md', 'One');
    expect(plan([unchanged], scan(file('chapters/one.md', 'One')))).toEqual({
      status: 'ready',
      actions: [],
      issues: [],
    });

    const reappeared = fixtureArtifact(2, 'chapters/two.md', 'Two', 'missing');
    expect(plan([reappeared], scan(file('chapters/two.md', 'Two')))).toEqual({
      status: 'ready',
      actions: [
        {
          kind: 'availability-change',
          artifactId: reappeared.artifact.id,
          expectedVersionId: reappeared.version.id,
          expectedRelativePath: reappeared.artifact.relativePath,
          expectedStatus: 'missing',
          status: 'present',
          relativePath: reappeared.artifact.relativePath,
        },
      ],
      issues: [],
    });

    const reappearedEdited = fixtureArtifact(5, 'chapters/five.md', 'Before', 'missing');
    expect(plan([reappearedEdited], scan(file('chapters/five.md', 'After'))).actions).toEqual([
      {
        kind: 'external-edit',
        artifactId: reappearedEdited.artifact.id,
        expectedVersionId: reappearedEdited.version.id,
        expectedRelativePath: reappearedEdited.artifact.relativePath,
        file: file('chapters/five.md', 'After'),
      },
      {
        kind: 'availability-change',
        artifactId: reappearedEdited.artifact.id,
        expectedVersionId: reappearedEdited.version.id,
        expectedRelativePath: reappearedEdited.artifact.relativePath,
        expectedStatus: 'missing',
        status: 'present',
        relativePath: reappearedEdited.artifact.relativePath,
      },
    ]);

    const edited = fixtureArtifact(3, 'chapters/three.md', 'Before');
    expect(plan([edited], scan(file('chapters/three.md', 'After'))).actions).toEqual([
      {
        kind: 'external-edit',
        artifactId: edited.artifact.id,
        expectedVersionId: edited.version.id,
        expectedRelativePath: edited.artifact.relativePath,
        file: file('chapters/three.md', 'After'),
      },
    ]);

    const caseRenamed = fixtureArtifact(4, 'Chapters/Four.md', 'Before');
    expect(plan([caseRenamed], scan(file('chapters/four.md', 'After'))).actions).toEqual([
      {
        kind: 'path-change',
        artifactId: caseRenamed.artifact.id,
        expectedVersionId: caseRenamed.version.id,
        expectedRelativePath: 'Chapters/Four.md',
        relativePath: 'chapters/four.md',
      },
      {
        kind: 'external-edit',
        artifactId: caseRenamed.artifact.id,
        expectedVersionId: caseRenamed.version.id,
        expectedRelativePath: caseRenamed.artifact.relativePath,
        file: file('chapters/four.md', 'After'),
      },
    ]);
  });

  it('preserves stable identity for one globally unique same-content rename', () => {
    const moved = fixtureArtifact(1, 'old/chapter.md', 'Same');
    expect(plan([moved], scan(file('new/chapter.md', 'Same')))).toEqual({
      status: 'ready',
      actions: [
        {
          kind: 'path-change',
          artifactId: moved.artifact.id,
          expectedVersionId: moved.version.id,
          expectedRelativePath: 'old/chapter.md',
          relativePath: 'new/chapter.md',
        },
      ],
      issues: [],
    });

    const previouslyMissing = fixtureArtifact(2, 'old/missing.md', 'Same', 'missing');
    expect(plan([previouslyMissing], scan(file('new/present.md', 'Same'))).actions).toEqual([
      {
        kind: 'path-change',
        artifactId: previouslyMissing.artifact.id,
        expectedVersionId: previouslyMissing.version.id,
        expectedRelativePath: previouslyMissing.artifact.relativePath,
        relativePath: 'new/present.md',
      },
      {
        kind: 'availability-change',
        artifactId: previouslyMissing.artifact.id,
        expectedVersionId: previouslyMissing.version.id,
        expectedRelativePath: previouslyMissing.artifact.relativePath,
        expectedStatus: 'missing',
        status: 'present',
        relativePath: 'new/present.md',
      },
    ]);
  });

  it('represents additions and missing files without inferring rename-plus-edit', () => {
    const missing = fixtureArtifact(1, 'old/chapter.md', 'Before');
    expect(plan([missing], scan(file('new/chapter.md', 'After')))).toEqual({
      status: 'ready',
      actions: [
        {
          kind: 'availability-change',
          artifactId: missing.artifact.id,
          expectedVersionId: missing.version.id,
          expectedRelativePath: missing.artifact.relativePath,
          expectedStatus: 'present',
          status: 'missing',
          relativePath: 'old/chapter.md',
        },
        { kind: 'addition', file: file('new/chapter.md', 'After') },
      ],
      issues: [],
    });

    const alreadyMissing = fixtureArtifact(2, 'gone.md', 'Gone', 'missing');
    expect(plan([alreadyMissing], scan())).toEqual({ status: 'ready', actions: [], issues: [] });
  });

  it('does not guess duplicate-content or copy-versus-rename identity', () => {
    const present = fixtureArtifact(1, 'present.md', 'Shared');
    const missing = fixtureArtifact(2, 'missing.md', 'Shared');
    expect(
      plan([present, missing], scan(file('present.md', 'Shared'), file('copy.md', 'Shared'))),
    ).toEqual({
      status: 'needs-review',
      actions: [],
      issues: [
        {
          code: 'ambiguous-rename',
          artifactIds: [present.artifact.id, missing.artifact.id],
          relativePaths: ['copy.md'],
        },
      ],
    });

    const unique = fixtureArtifact(3, 'old.md', 'Same');
    expect(plan([unique], scan(file('new-a.md', 'Same'), file('new-b.md', 'Same')))).toEqual({
      status: 'needs-review',
      actions: [],
      issues: [
        {
          code: 'ambiguous-rename',
          artifactIds: [unique.artifact.id],
          relativePaths: ['new-a.md', 'new-b.md'],
        },
      ],
    });

    const missingA = fixtureArtifact(4, 'old-a.md', 'Duplicate');
    const missingB = fixtureArtifact(5, 'old-b.md', 'Duplicate');
    expect(plan([missingA, missingB], scan(file('new.md', 'Duplicate')))).toEqual({
      status: 'needs-review',
      actions: [],
      issues: [
        {
          code: 'ambiguous-rename',
          artifactIds: [missingA.artifact.id, missingB.artifact.id],
          relativePaths: ['new.md'],
        },
      ],
    });
  });

  it('applies no partial plan when the scanner reports unsafe evidence', () => {
    const edited = fixtureArtifact(1, 'chapter.md', 'Before');
    const unsafePath = validateProjectObservedPath('linked.md');
    if (unsafePath === undefined) throw new Error('Expected safe issue path');
    expect(
      plan([edited], {
        markdownFiles: [file('chapter.md', 'After')],
        issues: [{ code: 'unsafe-entry', artifactIds: [], relativePaths: [unsafePath] }],
      }),
    ).toEqual({
      status: 'needs-review',
      actions: [],
      issues: [{ code: 'unsafe-entry', artifactIds: [], relativePaths: ['linked.md'] }],
    });

    const other = fixtureArtifact(2, 'other.md', 'Other');
    const secondPath = validateProjectObservedPath('second.md');
    if (secondPath === undefined) throw new Error('Expected safe issue path');
    expect(
      plan([edited, other], {
        markdownFiles: [],
        issues: [
          {
            code: 'unsafe-entry',
            artifactIds: [other.artifact.id, edited.artifact.id, other.artifact.id],
            relativePaths: [secondPath, unsafePath, secondPath],
          },
        ],
      }).issues,
    ).toEqual([
      {
        code: 'unsafe-entry',
        artifactIds: [edited.artifact.id, other.artifact.id],
        relativePaths: ['linked.md', 'second.md'],
      },
    ]);
  });

  it('is deterministic, idempotent, and does not mutate inputs', () => {
    const first = fixtureArtifact(1, 'first.md', 'Before');
    const second = fixtureArtifact(2, 'second.md', 'Same', 'missing');
    const input = {
      graph: graph([second, first]),
      fileStates: [second.state, first.state],
      scan: scan(file('SECOND.md', 'Same'), file('first.md', 'After'), file('added.md', 'New')),
    };
    const before = JSON.stringify(input);
    const firstPlan = planProjectFileReconciliation(input);
    const secondPlan = planProjectFileReconciliation({
      graph: graph([first, second]),
      fileStates: [first.state, second.state],
      scan: scan(file('added.md', 'New'), file('first.md', 'After'), file('SECOND.md', 'Same')),
    });

    expect(firstPlan).toEqual(secondPlan);
    expect(JSON.stringify(input)).toBe(before);
    expect(planProjectFileReconciliation(input)).toEqual(firstPlan);
  });
});
