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
import { isAbsolute, join } from 'node:path';

import {
  hashContent,
  ProjectRelativeMarkdownPathSchema,
} from '@writers-block/writing-project-domain';

import type {
  ProjectObservedRelativePath,
  ProjectReconciliationIssue,
  ProjectReconciliationIssueCode,
} from '../contracts.js';
import type {
  ProjectFileScanner,
  ProjectFileScanLimits,
  ProjectFileScanResult,
  ProjectMarkdownObservation,
} from './ports.js';

export const DEFAULT_PROJECT_FILE_SCAN_LIMITS: ProjectFileScanLimits = {
  maxDepth: 32,
  maxEntries: 10_000,
  maxFileBytes: 4 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
};

interface Candidate {
  readonly observedPath: ProjectObservedRelativePath;
  readonly extension: '.md' | '.txt';
  readonly absolutePath: string;
  readonly stats: Stats;
}

type BoundedReadResult =
  | { readonly content: string; readonly byteLength: number }
  | {
      readonly issue: ProjectReconciliationIssue;
      readonly byteLength: number;
      readonly totalLimitReached: boolean;
    };

function lexicalCompare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function validateProjectObservedPath(
  value: string,
): ProjectObservedRelativePath | undefined {
  if (
    value.length === 0 ||
    value.length > 1_024 ||
    value !== value.normalize('NFC') ||
    value.startsWith('/') ||
    /^[A-Za-z]:/.test(value) ||
    value.includes('\\') ||
    value.includes('\0')
  ) {
    return undefined;
  }
  const segments = value.split('/');
  if (
    segments.some((segment) => segment === '' || segment === '.' || segment === '..') ||
    segments[0]?.toLowerCase() === '.writersblock'
  ) {
    return undefined;
  }
  return value as ProjectObservedRelativePath;
}

function issue(
  code: ProjectReconciliationIssueCode,
  path?: ProjectObservedRelativePath,
): ProjectReconciliationIssue {
  return { code, artifactIds: [], relativePaths: path === undefined ? [] : [path] };
}

function readBoundedFile(
  candidate: Candidate,
  limits: ProjectFileScanLimits,
  totalBytes: number,
): BoundedReadResult {
  if (candidate.stats.size > limits.maxFileBytes) {
    return {
      issue: issue('scan-limit-exceeded', candidate.observedPath),
      byteLength: 0,
      totalLimitReached: false,
    };
  }
  if (totalBytes + candidate.stats.size > limits.maxTotalBytes) {
    return {
      issue: issue('scan-limit-exceeded', candidate.observedPath),
      byteLength: 0,
      totalLimitReached: true,
    };
  }

  let descriptor: number | undefined;
  let byteLength = 0;
  try {
    if (!Number.isInteger(constants.O_NOFOLLOW) || constants.O_NOFOLLOW === 0) {
      return {
        issue: issue('unsafe-entry', candidate.observedPath),
        byteLength,
        totalLimitReached: false,
      };
    }
    descriptor = openSync(candidate.absolutePath, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = fstatSync(descriptor);
    const current = lstatSync(candidate.absolutePath);
    if (
      !opened.isFile() ||
      !current.isFile() ||
      opened.dev !== current.dev ||
      opened.ino !== current.ino
    ) {
      return {
        issue: issue('unsafe-entry', candidate.observedPath),
        byteLength,
        totalLimitReached: false,
      };
    }
    if (opened.size > limits.maxFileBytes) {
      return {
        issue: issue('scan-limit-exceeded', candidate.observedPath),
        byteLength,
        totalLimitReached: false,
      };
    }
    if (totalBytes + opened.size > limits.maxTotalBytes) {
      return {
        issue: issue('scan-limit-exceeded', candidate.observedPath),
        byteLength,
        totalLimitReached: true,
      };
    }
    const capacity = Math.min(limits.maxFileBytes, limits.maxTotalBytes - totalBytes) + 1;
    const buffer = Buffer.alloc(capacity);
    while (byteLength < capacity) {
      const count = readSync(descriptor, buffer, byteLength, capacity - byteLength, null);
      if (count === 0) break;
      byteLength += count;
    }
    if (byteLength > limits.maxFileBytes) {
      return {
        issue: issue('scan-limit-exceeded', candidate.observedPath),
        byteLength,
        totalLimitReached: false,
      };
    }
    if (totalBytes + byteLength > limits.maxTotalBytes) {
      return {
        issue: issue('scan-limit-exceeded', candidate.observedPath),
        byteLength,
        totalLimitReached: true,
      };
    }
    const bytes = buffer.subarray(0, byteLength);
    try {
      return {
        content: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        byteLength: bytes.length,
      };
    } catch {
      return {
        issue: issue('invalid-utf8', candidate.observedPath),
        byteLength,
        totalLimitReached: false,
      };
    }
  } catch {
    return {
      issue: issue('file-inaccessible', candidate.observedPath),
      byteLength,
      totalLimitReached: false,
    };
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // The scan result already contains the bounded read outcome.
      }
    }
  }
}

function normalizedLimits(
  overrides?: Partial<ProjectFileScanLimits>,
): ProjectFileScanLimits | undefined {
  const limits = { ...DEFAULT_PROJECT_FILE_SCAN_LIMITS, ...overrides };
  return (Object.keys(DEFAULT_PROJECT_FILE_SCAN_LIMITS) as (keyof ProjectFileScanLimits)[]).every(
    (key) =>
      Number.isSafeInteger(limits[key]) &&
      limits[key] > 0 &&
      limits[key] <= DEFAULT_PROJECT_FILE_SCAN_LIMITS[key],
  )
    ? limits
    : undefined;
}

function sortIssues(issues: ProjectReconciliationIssue[]): void {
  issues.sort((left, right) => {
    const code = lexicalCompare(left.code, right.code);
    if (code !== 0) return code;
    return lexicalCompare(
      String(left.relativePaths[0] ?? ''),
      String(right.relativePaths[0] ?? ''),
    );
  });
}

export function findPortablePathCollisions(
  paths: readonly ProjectObservedRelativePath[],
): readonly (readonly ProjectObservedRelativePath[])[] {
  const byKey = new Map<string, ProjectObservedRelativePath[]>();
  for (const path of paths) {
    const key = path.toLowerCase();
    const group = byKey.get(key) ?? [];
    group.push(path);
    byKey.set(key, group);
  }
  return [...byKey.values()]
    .filter((group) => group.length > 1)
    .map((group) => group.sort(lexicalCompare))
    .sort((left, right) => lexicalCompare(left[0], right[0]));
}

export const nodeProjectFileScanner: ProjectFileScanner = {
  scan(projectRoot, overrides): ProjectFileScanResult {
    const limits = normalizedLimits(overrides);
    if (limits === undefined) {
      return { markdownFiles: [], issues: [issue('scan-limit-exceeded')] };
    }
    if (!isAbsolute(projectRoot)) return { markdownFiles: [], issues: [issue('unsafe-entry')] };
    const activeLimits: ProjectFileScanLimits = limits;

    const issues: ProjectReconciliationIssue[] = [];
    const candidates: Candidate[] = [];
    let entryCount = 0;
    let stopped = false;
    let entryLimitExceeded = false;

    function walk(absoluteDirectory: string, relativeDirectory: string, depth: number): void {
      if (stopped) return;
      let names: string[];
      try {
        const before = lstatSync(absoluteDirectory);
        if (!before.isDirectory()) {
          issues.push(issue('unsafe-entry', validateProjectObservedPath(relativeDirectory)));
          return;
        }
        const directory = opendirSync(absoluteDirectory);
        names = [];
        try {
          const remaining = activeLimits.maxEntries - entryCount;
          while (names.length <= remaining) {
            const entry = directory.readSync();
            if (entry === null) break;
            if (depth === 0 && entry.name.toLowerCase() === '.writersblock') continue;
            names.push(entry.name);
          }
        } finally {
          directory.closeSync();
        }
        const after = lstatSync(absoluteDirectory);
        if (!after.isDirectory() || before.dev !== after.dev || before.ino !== after.ino) {
          issues.push(issue('unsafe-entry', validateProjectObservedPath(relativeDirectory)));
          return;
        }
        if (names.length > activeLimits.maxEntries - entryCount) {
          entryLimitExceeded = true;
          stopped = true;
          return;
        }
        names.sort(
          (left, right) =>
            lexicalCompare(left.normalize('NFC'), right.normalize('NFC')) ||
            lexicalCompare(left, right),
        );
      } catch {
        issues.push(issue('file-inaccessible', validateProjectObservedPath(relativeDirectory)));
        return;
      }

      for (const name of names) {
        if (stopped) return;
        entryCount += 1;
        const relativePath = relativeDirectory === '' ? name : `${relativeDirectory}/${name}`;
        const safePath = validateProjectObservedPath(relativePath);
        if (entryCount > activeLimits.maxEntries) {
          entryLimitExceeded = true;
          stopped = true;
          return;
        }
        const absolutePath = join(absoluteDirectory, name);
        let stats: Stats;
        try {
          stats = lstatSync(absolutePath);
        } catch {
          issues.push(issue('file-inaccessible', safePath));
          continue;
        }
        if (safePath === undefined) {
          issues.push(issue('unsafe-entry'));
          continue;
        }
        if (stats.isDirectory()) {
          if (depth + 1 > activeLimits.maxDepth) {
            issues.push(issue('scan-limit-exceeded', safePath));
            continue;
          }
          walk(absolutePath, safePath, depth + 1);
          continue;
        }
        if (!stats.isFile()) {
          issues.push(issue('unsafe-entry', safePath));
          continue;
        }
        const lower = safePath.toLowerCase();
        const extension = lower.endsWith('.md')
          ? '.md'
          : lower.endsWith('.txt')
            ? '.txt'
            : undefined;
        if (extension !== undefined)
          candidates.push({ observedPath: safePath, extension, absolutePath, stats });
      }
    }

    walk(projectRoot, '', 0);

    if (entryLimitExceeded) {
      return { markdownFiles: [], issues: [issue('scan-limit-exceeded')] };
    }

    const collisionKeys = new Set<string>();
    for (const group of findPortablePathCollisions(
      candidates.map((candidate) => candidate.observedPath),
    )) {
      collisionKeys.add(group[0].toLowerCase());
      issues.push({
        code: 'portable-path-collision',
        artifactIds: [],
        relativePaths: group,
      });
    }

    const markdownFiles: ProjectMarkdownObservation[] = [];
    let totalBytes = 0;
    for (const candidate of candidates.sort((left, right) =>
      lexicalCompare(left.observedPath, right.observedPath),
    )) {
      if (collisionKeys.has(candidate.observedPath.toLowerCase())) continue;
      const read = readBoundedFile(candidate, activeLimits, totalBytes);
      totalBytes += read.byteLength;
      if ('issue' in read) {
        issues.push(read.issue);
        if (read.totalLimitReached) break;
        continue;
      }
      if (candidate.extension === '.txt') {
        issues.push(issue('plain-text-requires-import', candidate.observedPath));
        continue;
      }
      const relativePath = ProjectRelativeMarkdownPathSchema.safeParse(candidate.observedPath);
      if (!relativePath.success) {
        issues.push(issue('unsafe-entry'));
        continue;
      }
      markdownFiles.push({
        relativePath: relativePath.data,
        observedPath: candidate.observedPath,
        content: read.content,
        contentHash: hashContent(read.content),
        byteLength: read.byteLength,
      });
    }

    sortIssues(issues);
    return { markdownFiles, issues };
  },
};
