import type { ProjectId, TextRange } from '@writers-block/writing-project-domain';
import { ProjectStoreError, type WritingProjectStore } from '@writers-block/writing-project-store';

import {
  ListProjectArtifactsToolInputSchema,
  ListProjectArtifactsToolOutputSchema,
  MAX_TOOL_READ_CHARACTERS,
  MAX_TOOL_SNIPPET_CHARACTERS,
  ReadProjectArtifactToolInputSchema,
  ReadProjectArtifactToolOutputSchema,
  SearchProjectToolInputSchema,
  SearchProjectToolOutputSchema,
  type ListProjectArtifactsToolInput,
  type ListProjectArtifactsToolOutput,
  type ReadProjectArtifactToolInput,
  type ReadProjectArtifactToolOutput,
  type SearchProjectToolInput,
  type SearchProjectToolOutput,
} from './project-read-tool-contracts.js';

export type ProjectReadToolErrorCode =
  | 'ARTIFACT_NOT_FOUND'
  | 'CANCELLED'
  | 'INTERNAL_ERROR'
  | 'INVALID_QUERY'
  | 'INVALID_RANGE'
  | 'NO_ACTIVE_PROJECT'
  | 'STALE_PROJECT'
  | 'VERSION_NOT_FOUND';

export class ProjectReadToolError extends Error {
  constructor(readonly code: ProjectReadToolErrorCode) {
    super(code);
    this.name = 'ProjectReadToolError';
  }
}

export interface ProjectReadToolOptions {
  /** Main-owned guard for mutation-adjacent reads. Never exposed in provider tool input. */
  readonly requireCurrent?: boolean;
  readonly signal?: AbortSignal;
}

export interface ProjectReadTools {
  listArtifacts(
    input: ListProjectArtifactsToolInput,
    options?: ProjectReadToolOptions,
  ): ListProjectArtifactsToolOutput;
  readArtifact(
    input: ReadProjectArtifactToolInput,
    options?: ProjectReadToolOptions,
  ): ReadProjectArtifactToolOutput;
  searchProject(
    input: SearchProjectToolInput,
    options?: ProjectReadToolOptions,
  ): SearchProjectToolOutput;
}

export interface ProjectReadToolsDependencies {
  readonly getActiveStore: () => WritingProjectStore | undefined;
  readonly projectId: ProjectId;
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted === true) throw new ProjectReadToolError('CANCELLED');
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function normalizeWithOffsets(value: string): {
  readonly endOffsets: readonly number[];
  readonly normalized: string;
  readonly startOffsets: readonly number[];
} {
  const normalizedParts: string[] = [];
  const startOffsets: number[] = [];
  const endOffsets: number[] = [];
  let offset = 0;
  for (const character of value) {
    const start = offset;
    offset += character.length;
    const normalized = character
      .normalize('NFD')
      .toLowerCase()
      .replace(/\p{M}+/gu, '');
    normalizedParts.push(normalized);
    for (let index = 0; index < normalized.length; index += 1) {
      startOffsets.push(start);
      endOffsets.push(offset);
    }
  }
  return { endOffsets, normalized: normalizedParts.join(''), startOffsets };
}

function queryTerms(query: string): readonly string[] {
  return [
    ...query
      .normalize('NFD')
      .toLowerCase()
      .matchAll(/[\p{L}\p{N}_]+/gu),
  ].map(([term]) => term.replace(/\p{M}+/gu, ''));
}

function firstMatchRange(content: string, query: string): TextRange | undefined {
  const normalized = normalizeWithOffsets(content);
  let best: TextRange | undefined;
  for (const term of queryTerms(query)) {
    if (term.length === 0) continue;
    const index = normalized.normalized.indexOf(term);
    if (index < 0) continue;
    const start = normalized.startOffsets[index];
    const end = normalized.endOffsets[index + term.length - 1];
    if (start === undefined || end === undefined) continue;
    if (best === undefined || start < best.start) {
      best = { end, start, unit: 'utf16-code-unit' };
    }
  }
  return best;
}

function snippetRange(content: string, match: TextRange): TextRange {
  let start = Math.max(0, match.start - 200);
  let end = Math.min(content.length, start + MAX_TOOL_SNIPPET_CHARACTERS);
  start = Math.max(0, end - MAX_TOOL_SNIPPET_CHARACTERS);
  if (start > 0 && /[\uDC00-\uDFFF]/u.test(content[start] ?? '')) start -= 1;
  if (end < content.length && /[\uD800-\uDBFF]/u.test(content[end - 1] ?? '')) end -= 1;
  return { end, start, unit: 'utf16-code-unit' };
}

export function createProjectReadTools({
  getActiveStore,
  projectId,
}: ProjectReadToolsDependencies): ProjectReadTools {
  const activeStore = (): WritingProjectStore => {
    const store = getActiveStore();
    if (store === undefined) throw new ProjectReadToolError('NO_ACTIVE_PROJECT');
    if (store.projects.get().id !== projectId) throw new ProjectReadToolError('STALE_PROJECT');
    return store;
  };

  return Object.freeze({
    listArtifacts(
      input: ListProjectArtifactsToolInput,
      options: ProjectReadToolOptions = {},
    ): ListProjectArtifactsToolOutput {
      checkCancelled(options.signal);
      const parsed = ListProjectArtifactsToolInputSchema.safeParse(input);
      if (!parsed.success) throw new ProjectReadToolError('INTERNAL_ERROR');
      const store = activeStore();
      const limit = parsed.data.limit ?? 100;
      const candidates = store.artifacts
        .list()
        .filter(
          (artifact) =>
            artifact.lifecycleStatus === 'active' &&
            (parsed.data.artifactTypeKey === undefined ||
              artifact.artifactType.key === parsed.data.artifactTypeKey),
        )
        .sort((left, right) => compareText(left.id, right.id));
      const artifacts = candidates.slice(0, limit).map((artifact) => {
        checkCancelled(options.signal);
        const availability = store.artifactFiles.get(artifact.id)?.status;
        if (availability === undefined) throw new ProjectReadToolError('INTERNAL_ERROR');
        return {
          artifactId: artifact.id,
          artifactType: artifact.artifactType,
          availability,
          title: artifact.title,
          versionId: artifact.currentVersionId,
        };
      });
      checkCancelled(options.signal);
      return ListProjectArtifactsToolOutputSchema.parse({
        artifacts,
        truncated: candidates.length > artifacts.length,
      });
    },
    readArtifact(
      input: ReadProjectArtifactToolInput,
      options: ProjectReadToolOptions = {},
    ): ReadProjectArtifactToolOutput {
      checkCancelled(options.signal);
      const parsed = ReadProjectArtifactToolInputSchema.safeParse(input);
      if (!parsed.success) throw new ProjectReadToolError('INVALID_RANGE');
      const store = activeStore();
      const artifact = store.artifacts.get(parsed.data.artifactId);
      if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
        throw new ProjectReadToolError('ARTIFACT_NOT_FOUND');
      }
      if (options.requireCurrent === true && artifact.currentVersionId !== parsed.data.versionId) {
        throw new ProjectReadToolError('STALE_PROJECT');
      }
      const version = store.artifacts.getVersion(parsed.data.versionId);
      if (version === undefined || version.artifactId !== artifact.id) {
        throw new ProjectReadToolError('VERSION_NOT_FOUND');
      }
      const requested = parsed.data.range;
      if (
        requested !== undefined &&
        (requested.end > version.content.length ||
          requested.end - requested.start > MAX_TOOL_READ_CHARACTERS)
      ) {
        throw new ProjectReadToolError('INVALID_RANGE');
      }
      const range =
        requested ??
        ({
          end: Math.min(version.content.length, MAX_TOOL_READ_CHARACTERS),
          start: 0,
          unit: 'utf16-code-unit',
        } as const);
      const availability = store.artifactFiles.get(artifact.id)?.status;
      if (availability === undefined) throw new ProjectReadToolError('INTERNAL_ERROR');
      checkCancelled(options.signal);
      return ReadProjectArtifactToolOutputSchema.parse({
        artifactId: artifact.id,
        artifactType: artifact.artifactType,
        availability,
        range,
        text: version.content.slice(range.start, range.end),
        title: artifact.title,
        totalUtf16Length: version.content.length,
        truncated: range.start > 0 || range.end < version.content.length,
        versionId: version.id,
      });
    },
    searchProject(
      input: SearchProjectToolInput,
      options: ProjectReadToolOptions = {},
    ): SearchProjectToolOutput {
      checkCancelled(options.signal);
      const parsed = SearchProjectToolInputSchema.safeParse(input);
      if (!parsed.success || queryTerms(input.query).length === 0) {
        throw new ProjectReadToolError('INVALID_QUERY');
      }
      const store = activeStore();
      try {
        const limit = parsed.data.limit ?? 8;
        const hits = store.artifactSearch.search({ ...parsed.data, limit });
        const results: SearchProjectToolOutput['results'][number][] = [];
        for (const hit of hits) {
          checkCancelled(options.signal);
          const artifact = store.artifacts.get(hit.artifactId);
          const version = store.artifacts.getVersion(hit.versionId);
          if (
            artifact === undefined ||
            artifact.lifecycleStatus !== 'active' ||
            version === undefined ||
            version.artifactId !== artifact.id ||
            artifact.currentVersionId !== version.id
          ) {
            throw new ProjectReadToolError('INTERNAL_ERROR');
          }
          const matchRange = firstMatchRange(version.content, parsed.data.query);
          if (matchRange === undefined) continue;
          const contextRange = snippetRange(version.content, matchRange);
          results.push({
            artifactId: artifact.id,
            matchRange,
            snippet: version.content.slice(contextRange.start, contextRange.end),
            snippetRange: contextRange,
            title: artifact.title,
            versionId: version.id,
          });
        }
        checkCancelled(options.signal);
        return SearchProjectToolOutputSchema.parse({
          results,
          truncated: hits.length >= limit,
        });
      } catch (error) {
        if (error instanceof ProjectReadToolError) throw error;
        if (error instanceof ProjectStoreError && error.code === 'search-query-invalid') {
          throw new ProjectReadToolError('INVALID_QUERY');
        }
        throw new ProjectReadToolError('INTERNAL_ERROR');
      }
    },
  });
}
