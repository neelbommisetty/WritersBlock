import {
  hashContent,
  projectRelativeMarkdownPathKey,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactId,
  type ArtifactVersion,
  type ArtifactVersionId,
  type ContentHash,
  type ProjectRelativeMarkdownPath,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import type {
  ArtifactFileAvailability,
  ArtifactFileAvailabilityStatus,
  ProjectReconciliationIssue,
} from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import type { ProjectFileScanResult, ProjectMarkdownObservation } from './ports.js';

export type ProjectFileReconciliationAction =
  | {
      readonly kind: 'addition';
      readonly file: ProjectMarkdownObservation;
    }
  | {
      readonly kind: 'external-edit';
      readonly artifactId: ArtifactId;
      readonly expectedVersionId: ArtifactVersionId;
      readonly expectedRelativePath: ProjectRelativeMarkdownPath;
      readonly file: ProjectMarkdownObservation;
    }
  | {
      readonly kind: 'path-change';
      readonly artifactId: ArtifactId;
      readonly expectedVersionId: ArtifactVersionId;
      readonly expectedRelativePath: ProjectRelativeMarkdownPath;
      readonly relativePath: ProjectRelativeMarkdownPath;
    }
  | {
      readonly kind: 'availability-change';
      readonly artifactId: ArtifactId;
      readonly expectedVersionId: ArtifactVersionId;
      readonly expectedRelativePath: ProjectRelativeMarkdownPath;
      readonly expectedStatus: ArtifactFileAvailabilityStatus;
      readonly status: ArtifactFileAvailabilityStatus;
      readonly relativePath: ProjectRelativeMarkdownPath;
    };

export type ProjectFileReconciliationPlan =
  | {
      readonly status: 'ready';
      readonly actions: readonly ProjectFileReconciliationAction[];
      readonly issues: readonly [];
    }
  | {
      readonly status: 'needs-review';
      readonly actions: readonly [];
      readonly issues: readonly [ProjectReconciliationIssue, ...ProjectReconciliationIssue[]];
    };

export interface ProjectFileReconciliationPlanningInput {
  readonly graph: WritingProjectGraph;
  readonly fileStates: readonly ArtifactFileAvailability[];
  readonly scan: ProjectFileScanResult;
}

interface IndexedArtifact {
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
  readonly state: ArtifactFileAvailability;
}

function lexicalCompare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortIssues(issues: readonly ProjectReconciliationIssue[]): ProjectReconciliationIssue[] {
  return issues
    .map((value) => ({
      code: value.code,
      artifactIds: [...new Set(value.artifactIds)].sort(lexicalCompare),
      relativePaths: [...new Set(value.relativePaths)].sort(lexicalCompare),
    }))
    .sort((left, right) => {
      const code = lexicalCompare(left.code, right.code);
      if (code !== 0) return code;
      const artifacts = lexicalCompare(left.artifactIds.join('\0'), right.artifactIds.join('\0'));
      if (artifacts !== 0) return artifacts;
      return lexicalCompare(left.relativePaths.join('\0'), right.relativePaths.join('\0'));
    });
}

function indexArtifacts(input: ProjectFileReconciliationPlanningInput): IndexedArtifact[] {
  if (!validateWritingProjectGraph(input.graph).valid) throw new ProjectStoreError('store-invalid');
  const versions = new Map(input.graph.artifactVersions.map((version) => [version.id, version]));
  const states = new Map(input.fileStates.map((state) => [state.artifactId, state]));
  if (states.size !== input.fileStates.length || states.size !== input.graph.artifacts.length) {
    throw new ProjectStoreError('store-invalid');
  }
  return [...input.graph.artifacts]
    .sort((left, right) => lexicalCompare(left.id, right.id))
    .map((artifact) => {
      const version = versions.get(artifact.currentVersionId);
      const state = states.get(artifact.id);
      if (version === undefined || state === undefined)
        throw new ProjectStoreError('store-invalid');
      return { artifact, version, state };
    });
}

function groupByHash<T>(
  values: readonly T[],
  hash: (value: T) => ContentHash,
): Map<ContentHash, T[]> {
  const groups = new Map<ContentHash, T[]>();
  for (const value of values) {
    const key = hash(value);
    const group = groups.get(key) ?? [];
    group.push(value);
    groups.set(key, group);
  }
  return groups;
}

function sortActions(
  actions: readonly ProjectFileReconciliationAction[],
): ProjectFileReconciliationAction[] {
  const rank: Record<ProjectFileReconciliationAction['kind'], number> = {
    'path-change': 0,
    'external-edit': 1,
    'availability-change': 2,
    addition: 3,
  };
  const key = (action: ProjectFileReconciliationAction): string =>
    action.kind === 'addition'
      ? `~${action.file.relativePath}`
      : `${action.artifactId}\0${String(rank[action.kind])}`;
  return [...actions].sort((left, right) => lexicalCompare(key(left), key(right)));
}

export function planProjectFileReconciliation(
  input: ProjectFileReconciliationPlanningInput,
): ProjectFileReconciliationPlan {
  const artifacts = indexArtifacts(input);
  if (input.scan.issues.length > 0) {
    const issues = sortIssues(input.scan.issues);
    return {
      status: 'needs-review',
      actions: [],
      issues: issues as [ProjectReconciliationIssue, ...ProjectReconciliationIssue[]],
    };
  }

  const files = [...input.scan.markdownFiles].sort((left, right) =>
    lexicalCompare(left.relativePath, right.relativePath),
  );
  if (
    files.some(
      (file) =>
        file.observedPath !== file.relativePath ||
        hashContent(file.content) !== file.contentHash ||
        Buffer.byteLength(file.content) !== file.byteLength,
    )
  ) {
    throw new ProjectStoreError('store-invalid');
  }
  const filesByPathKey = new Map(
    files.map((file) => [projectRelativeMarkdownPathKey(file.relativePath), file]),
  );
  if (filesByPathKey.size !== files.length) throw new ProjectStoreError('store-invalid');

  const actions: ProjectFileReconciliationAction[] = [];
  const matchedArtifactIds = new Set<ArtifactId>();
  const matchedPaths = new Set<ProjectRelativeMarkdownPath>();

  for (const indexed of artifacts) {
    const file = filesByPathKey.get(projectRelativeMarkdownPathKey(indexed.artifact.relativePath));
    if (file === undefined) continue;
    matchedArtifactIds.add(indexed.artifact.id);
    matchedPaths.add(file.relativePath);
    if (file.relativePath !== indexed.artifact.relativePath) {
      actions.push({
        kind: 'path-change',
        artifactId: indexed.artifact.id,
        expectedVersionId: indexed.version.id,
        expectedRelativePath: indexed.artifact.relativePath,
        relativePath: file.relativePath,
      });
    }
    if (file.contentHash !== indexed.version.contentHash) {
      actions.push({
        kind: 'external-edit',
        artifactId: indexed.artifact.id,
        expectedVersionId: indexed.version.id,
        expectedRelativePath: indexed.artifact.relativePath,
        file,
      });
    }
    if (indexed.state.status === 'missing') {
      actions.push({
        kind: 'availability-change',
        artifactId: indexed.artifact.id,
        expectedVersionId: indexed.version.id,
        expectedRelativePath: indexed.artifact.relativePath,
        expectedStatus: 'missing',
        status: 'present',
        relativePath: file.relativePath,
      });
    }
  }

  const unmatchedArtifacts = artifacts.filter(
    (indexed) => !matchedArtifactIds.has(indexed.artifact.id),
  );
  const unmatchedFiles = files.filter((file) => !matchedPaths.has(file.relativePath));
  const missingByHash = groupByHash(unmatchedArtifacts, (indexed) => indexed.version.contentHash);
  const filesByHash = groupByHash(unmatchedFiles, (file) => file.contentHash);
  const allArtifactsByHash = groupByHash(artifacts, (indexed) => indexed.version.contentHash);
  const safelyRenamedArtifactIds = new Set<ArtifactId>();
  const safelyRenamedPaths = new Set<ProjectRelativeMarkdownPath>();
  const ambiguities: ProjectReconciliationIssue[] = [];

  for (const hash of [...missingByHash.keys()].sort(lexicalCompare)) {
    const missing = missingByHash.get(hash) ?? [];
    const candidates = filesByHash.get(hash) ?? [];
    if (candidates.length === 0) continue;
    const global = allArtifactsByHash.get(hash) ?? [];
    if (missing.length === 1 && candidates.length === 1 && global.length === 1) {
      const indexed = missing[0];
      const file = candidates[0];
      safelyRenamedArtifactIds.add(indexed.artifact.id);
      safelyRenamedPaths.add(file.relativePath);
      actions.push({
        kind: 'path-change',
        artifactId: indexed.artifact.id,
        expectedVersionId: indexed.version.id,
        expectedRelativePath: indexed.artifact.relativePath,
        relativePath: file.relativePath,
      });
      if (indexed.state.status === 'missing') {
        actions.push({
          kind: 'availability-change',
          artifactId: indexed.artifact.id,
          expectedVersionId: indexed.version.id,
          expectedRelativePath: indexed.artifact.relativePath,
          expectedStatus: 'missing',
          status: 'present',
          relativePath: file.relativePath,
        });
      }
      continue;
    }
    ambiguities.push({
      code: 'ambiguous-rename',
      artifactIds: global.map((indexed) => indexed.artifact.id).sort(lexicalCompare),
      relativePaths: candidates.map((file) => file.observedPath).sort(lexicalCompare),
    });
  }

  if (ambiguities.length > 0) {
    const issues = sortIssues(ambiguities);
    return {
      status: 'needs-review',
      actions: [],
      issues: issues as [ProjectReconciliationIssue, ...ProjectReconciliationIssue[]],
    };
  }

  for (const indexed of unmatchedArtifacts) {
    if (safelyRenamedArtifactIds.has(indexed.artifact.id) || indexed.state.status === 'missing') {
      continue;
    }
    actions.push({
      kind: 'availability-change',
      artifactId: indexed.artifact.id,
      expectedVersionId: indexed.version.id,
      expectedRelativePath: indexed.artifact.relativePath,
      expectedStatus: 'present',
      status: 'missing',
      relativePath: indexed.artifact.relativePath,
    });
  }
  for (const file of unmatchedFiles) {
    if (!safelyRenamedPaths.has(file.relativePath)) actions.push({ kind: 'addition', file });
  }

  return { status: 'ready', actions: sortActions(actions), issues: [] };
}
