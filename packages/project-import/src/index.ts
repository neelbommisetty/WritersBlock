import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  opendirSync,
  readSync,
  type Stats,
} from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';

import { hashContent, type ContentHash } from '@writers-block/writing-project-domain';
import { createProjectImportConfirmationRuntime } from './confirmation.js';

export type ProjectImportFileKind = 'markdown' | 'plain-text';
export type ProjectImportArtifactType =
  | 'character-notes'
  | 'manuscript'
  | 'outline'
  | 'other'
  | 'research'
  | 'world-notes';

export type ProjectImportIssueCode =
  | 'duplicate-content'
  | 'empty-source'
  | 'empty-file'
  | 'inaccessible-entry'
  | 'malformed-file'
  | 'oversize-file'
  | 'portable-path-collision'
  | 'scan-limit-exceeded'
  | 'symlink-entry'
  | 'unsupported-file';

export interface ProjectImportCandidate {
  readonly artifactType: ProjectImportArtifactType;
  readonly kind: ProjectImportFileKind;
  readonly label: string;
  readonly relativePath: string;
  readonly content: string;
  readonly contentHash: ContentHash;
  readonly byteLength: number;
  readonly typeConfidence: 'confident' | 'uncertain';
}

export interface ProjectImportIssue {
  readonly code: ProjectImportIssueCode;
  /** Safe basenames only. Never contains prose, absolute paths, or raw I/O details. */
  readonly labels: readonly string[];
  /** Present only for duplicate review; safe source-relative paths, never absolute paths. */
  readonly relativePaths?: readonly string[];
}

export interface ProjectImportScanResult {
  readonly candidates: readonly ProjectImportCandidate[];
  readonly issues: readonly ProjectImportIssue[];
}

export interface ProjectImportScanLimits {
  readonly maxDepth: number;
  readonly maxEntries: number;
  readonly maxFiles: number;
  readonly maxFileBytes: number;
  readonly maxTotalBytes: number;
}

export const DEFAULT_PROJECT_IMPORT_SCAN_LIMITS: ProjectImportScanLimits = {
  maxDepth: 24,
  maxEntries: 10_000,
  maxFiles: 2_000,
  maxFileBytes: 4 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
};

function lexicalCompare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 0x1f || codePoint === 0x7f;
  });
}

function safeLabel(value: string): string {
  const label = basename(value).normalize('NFC');
  return label.length > 0 && label.length <= 160 && !hasControlCharacter(label)
    ? label
    : 'unavailable';
}

function safeRelativePath(value: string): boolean {
  if (
    value.length === 0 ||
    value.length > 1_024 ||
    value !== value.normalize('NFC') ||
    value.startsWith('/') ||
    /^[A-Za-z]:/.test(value) ||
    value.includes('\\') ||
    hasControlCharacter(value)
  ) {
    return false;
  }
  return value.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function validateLimits(overrides: Partial<ProjectImportScanLimits>): ProjectImportScanLimits {
  const limits = { ...DEFAULT_PROJECT_IMPORT_SCAN_LIMITS, ...overrides };
  for (const key of Object.keys(limits) as Array<keyof ProjectImportScanLimits>) {
    const value = limits[key];
    if (
      !Number.isSafeInteger(value) ||
      value <= 0 ||
      value > DEFAULT_PROJECT_IMPORT_SCAN_LIMITS[key]
    ) {
      throw new TypeError('project-import-limit-invalid');
    }
  }
  return limits;
}

function identityMatches(left: Stats, right: Stats): boolean {
  return (
    left.isFile() &&
    right.isFile() &&
    left.nlink === 1 &&
    right.nlink === 1 &&
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.size === right.size &&
    left.mtimeMs === right.mtimeMs &&
    left.ctimeMs === right.ctimeMs
  );
}

type ReadResult =
  | { readonly status: 'ok'; readonly content: string; readonly byteLength: number }
  | { readonly status: 'inaccessible' | 'malformed' | 'oversize' };

function readFileNoFollow(path: string, maxBytes: number): ReadResult {
  let descriptor: number | undefined;
  try {
    if (!Number.isInteger(constants.O_NOFOLLOW) || constants.O_NOFOLLOW === 0) {
      return { status: 'inaccessible' };
    }
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const before = fstatSync(descriptor);
    if (!before.isFile() || before.nlink !== 1 || !Number.isSafeInteger(before.size)) {
      return { status: 'malformed' };
    }
    if (before.size > maxBytes) return { status: 'oversize' };
    const bytes = Buffer.alloc(Math.min(before.size + 1, maxBytes + 1));
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(descriptor, bytes, offset, bytes.length - offset, null);
      if (count === 0) break;
      offset += count;
    }
    if (offset > maxBytes) return { status: 'oversize' };
    const after = fstatSync(descriptor);
    const pathAfter = lstatSync(path);
    if (
      offset !== before.size ||
      !identityMatches(before, after) ||
      !identityMatches(after, pathAfter)
    ) {
      return { status: 'malformed' };
    }
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset));
      return content.includes('\0')
        ? { status: 'malformed' }
        : { status: 'ok', content, byteLength: offset };
    } catch {
      return { status: 'malformed' };
    }
  } catch {
    return { status: 'inaccessible' };
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

function listDirectoryBounded(
  path: string,
  maximum: number,
): { readonly status: 'ok'; readonly entries: readonly string[] } | { readonly status: 'limit' } {
  const directory = opendirSync(path);
  const entries: string[] = [];
  try {
    for (;;) {
      const entry = directory.readSync();
      if (entry === null) break;
      if (entries.length === maximum) return { status: 'limit' };
      entries.push(entry.name);
    }
  } finally {
    directory.closeSync();
  }
  entries.sort((left, right) => {
    const normalized = lexicalCompare(left.normalize('NFC'), right.normalize('NFC'));
    return normalized === 0 ? lexicalCompare(left, right) : normalized;
  });
  return { status: 'ok', entries };
}

function issue(code: ProjectImportIssueCode, label?: string): ProjectImportIssue {
  return { code, labels: label === undefined ? [] : [safeLabel(label)] };
}

const CLASSIFICATION_SIGNALS = [
  {
    artifactType: 'outline',
    patterns: [/\boutline\b/u, /\bsynopsis\b/u, /\bstory[ _-]?structure\b/u],
  },
  {
    artifactType: 'character-notes',
    patterns: [/\bcharacters?\b/u, /\bcast\b/u, /\bprotagonist\b/u],
  },
  {
    artifactType: 'world-notes',
    patterns: [/\bworld\b/u, /\bsetting\b/u, /\blore\b/u, /\blocations?\b/u],
  },
  {
    artifactType: 'research',
    patterns: [/\bresearch\b/u, /\bsources?\b/u, /\breferences?\b/u],
  },
  {
    artifactType: 'manuscript',
    patterns: [/\bmanuscript\b/u, /\bchapters?\b/u, /\bscenes?\b/u, /\bdrafts?\b/u],
  },
  {
    artifactType: 'other',
    patterns: [/\bnotes?\b/u, /\bideas?\b/u],
  },
] as const satisfies readonly {
  readonly artifactType: ProjectImportArtifactType;
  readonly patterns: readonly RegExp[];
}[];

function classifyArtifact(
  relativePath: string,
  content: string,
  kind: ProjectImportFileKind,
): {
  readonly artifactType: ProjectImportArtifactType;
  readonly typeConfidence: 'confident' | 'uncertain';
} {
  const evidence = `${relativePath} ${content.slice(0, 256)}`
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replaceAll(/[/.]/gu, ' ');
  const matches = CLASSIFICATION_SIGNALS.filter(({ patterns }) =>
    patterns.some((pattern) => pattern.test(evidence)),
  );
  const specificMatches = matches.filter(({ artifactType }) => artifactType !== 'other');
  const decisiveMatches = specificMatches.length > 0 ? specificMatches : matches;
  if (decisiveMatches.length === 1) {
    return { artifactType: decisiveMatches[0].artifactType, typeConfidence: 'confident' };
  }
  return {
    artifactType: kind === 'markdown' ? 'manuscript' : 'other',
    typeConfidence: 'uncertain',
  };
}

export function scanProjectImport(
  sourceDirectory: string,
  overrides: Partial<ProjectImportScanLimits> = {},
): ProjectImportScanResult {
  const limits = validateLimits(overrides);
  const candidates: ProjectImportCandidate[] = [];
  const issues: ProjectImportIssue[] = [];
  let entriesSeen = 0;
  let filesSeen = 0;
  let totalBytes = 0;
  let halted = false;

  if (!isAbsolute(sourceDirectory)) throw new TypeError('project-import-source-invalid');

  const walk = (absoluteDirectory: string, relativeDirectory: string, depth: number): void => {
    if (halted) return;
    let before: Stats;
    try {
      before = lstatSync(absoluteDirectory);
      if (before.isSymbolicLink()) {
        issues.push(issue('symlink-entry', relativeDirectory || sourceDirectory));
        return;
      }
      if (!before.isDirectory()) {
        issues.push(issue('malformed-file', relativeDirectory || sourceDirectory));
        return;
      }
      const remaining = Math.max(0, limits.maxEntries - entriesSeen);
      const listing = listDirectoryBounded(absoluteDirectory, remaining);
      if (listing.status === 'limit') {
        issues.push(issue('scan-limit-exceeded', relativeDirectory || sourceDirectory));
        halted = true;
        return;
      }
      entriesSeen += listing.entries.length;
      const after = lstatSync(absoluteDirectory);
      if (!after.isDirectory() || before.dev !== after.dev || before.ino !== after.ino) {
        issues.push(issue('malformed-file', relativeDirectory || sourceDirectory));
        return;
      }

      for (const name of listing.entries) {
        if (halted) break;
        const relativePath = relativeDirectory === '' ? name : `${relativeDirectory}/${name}`;
        const absolutePath = join(absoluteDirectory, name);
        if (!safeRelativePath(relativePath)) {
          issues.push(issue('malformed-file', name));
          continue;
        }
        let entry: Stats;
        try {
          entry = lstatSync(absolutePath);
        } catch {
          issues.push(issue('inaccessible-entry', name));
          continue;
        }
        if (entry.isSymbolicLink()) {
          issues.push(issue('symlink-entry', name));
          continue;
        }
        if (entry.isDirectory()) {
          if (depth >= limits.maxDepth) issues.push(issue('scan-limit-exceeded', name));
          else walk(absolutePath, relativePath, depth + 1);
          continue;
        }
        if (!entry.isFile()) {
          issues.push(issue('malformed-file', name));
          continue;
        }
        const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
        if (extension !== '.md' && extension !== '.txt') {
          issues.push(issue('unsupported-file', name));
          continue;
        }
        filesSeen += 1;
        if (filesSeen > limits.maxFiles) {
          issues.push(issue('scan-limit-exceeded', name));
          halted = true;
          break;
        }
        if (!Number.isSafeInteger(entry.size) || entry.size > limits.maxFileBytes) {
          issues.push(issue('oversize-file', name));
          continue;
        }
        if (totalBytes + entry.size > limits.maxTotalBytes) {
          issues.push(issue('scan-limit-exceeded', name));
          halted = true;
          break;
        }
        const read = readFileNoFollow(absolutePath, limits.maxFileBytes);
        if (read.status !== 'ok') {
          const code =
            read.status === 'oversize'
              ? 'oversize-file'
              : read.status === 'inaccessible'
                ? 'inaccessible-entry'
                : 'malformed-file';
          issues.push(issue(code, name));
          continue;
        }
        totalBytes += read.byteLength;
        if (totalBytes > limits.maxTotalBytes) {
          issues.push(issue('scan-limit-exceeded', name));
          halted = true;
          break;
        }
        if (read.content.trim().length === 0) {
          issues.push(issue('empty-file', name));
          continue;
        }
        const kind = extension === '.md' ? 'markdown' : 'plain-text';
        candidates.push({
          ...classifyArtifact(relativePath, read.content, kind),
          kind,
          label: safeLabel(name),
          relativePath,
          content: read.content,
          contentHash: hashContent(read.content),
          byteLength: read.byteLength,
        });
      }
    } catch {
      issues.push(issue('inaccessible-entry', relativeDirectory || sourceDirectory));
    }
  };

  walk(sourceDirectory, '', 0);
  candidates.sort((left, right) => lexicalCompare(left.relativePath, right.relativePath));

  if (candidates.length === 0 && issues.length === 0) issues.push(issue('empty-source'));

  const byHash = new Map<ContentHash, ProjectImportCandidate[]>();
  const byPortablePath = new Map<string, ProjectImportCandidate[]>();
  for (const candidate of candidates) {
    const group = byHash.get(candidate.contentHash) ?? [];
    group.push(candidate);
    byHash.set(candidate.contentHash, group);
    const pathKey = candidate.relativePath.normalize('NFC').toLowerCase();
    const pathGroup = byPortablePath.get(pathKey) ?? [];
    pathGroup.push(candidate);
    byPortablePath.set(pathKey, pathGroup);
  }
  const duplicateIssue = (
    code: 'duplicate-content' | 'portable-path-collision',
    group: readonly ProjectImportCandidate[],
  ): ProjectImportIssue => ({
    code,
    labels: [...new Set(group.map(({ label }) => label))].sort(lexicalCompare),
    relativePaths: [...new Set(group.map(({ relativePath }) => relativePath))].sort(lexicalCompare),
  });
  for (const group of byHash.values()) {
    if (group.length < 2) continue;
    issues.push(duplicateIssue('duplicate-content', group));
  }
  for (const group of byPortablePath.values()) {
    if (group.length < 2) continue;
    issues.push(duplicateIssue('portable-path-collision', group));
  }

  const normalizedIssues = issues.map((value) => ({
    code: value.code,
    labels: [...new Set(value.labels)].sort(lexicalCompare),
    ...(value.relativePaths === undefined
      ? {}
      : { relativePaths: [...new Set(value.relativePaths)].sort(lexicalCompare) }),
  }));
  const safeIssues = [
    ...new Map(
      normalizedIssues.map((value) => [
        `${value.code}\0${value.labels.join('\0')}\0${value.relativePaths?.join('\0') ?? ''}`,
        value,
      ]),
    ).values(),
  ]
    .map((value) => ({
      code: value.code,
      labels: value.labels,
      ...('relativePaths' in value ? { relativePaths: value.relativePaths } : {}),
    }))
    .sort((left, right) => {
      const code = lexicalCompare(left.code, right.code);
      if (code !== 0) return code;
      const labels = lexicalCompare(left.labels.join('\0'), right.labels.join('\0'));
      return labels === 0
        ? lexicalCompare(
            'relativePaths' in left ? (left.relativePaths?.join('\0') ?? '') : '',
            'relativePaths' in right ? (right.relativePaths?.join('\0') ?? '') : '',
          )
        : labels;
    });
  return { candidates, issues: safeIssues };
}

export * from './confirmation.js';

export const projectImportConfirmation = createProjectImportConfirmationRuntime({
  scan: scanProjectImport,
});
