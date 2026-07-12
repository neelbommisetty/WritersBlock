import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  opendirSync,
  realpathSync,
  renameSync,
  rmSync,
  type Stats,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

import {
  ArtifactIdSchema,
  ArtifactSchema,
  ArtifactVersionIdSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  ProjectIdSchema,
  ProjectRelativeMarkdownPathSchema,
  ProjectSchema,
  TimestampSchema,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  hashContent,
  projectRelativeMarkdownPathKey,
  type ArtifactId,
  type ArtifactVersionId,
  type ContentHash,
  type ProjectId,
  type ProjectRelativeMarkdownPath,
  type Timestamp,
} from '@writers-block/writing-project-domain';
import {
  createWritingProjectStore,
  openWritingProjectStore,
  type CreateWritingProjectStoreInput,
  type OpenWritingProjectStoreInput,
  type WritingProjectStore,
} from '@writers-block/writing-project-store';

import type {
  ProjectImportArtifactType,
  ProjectImportCandidate,
  ProjectImportScanResult,
} from './index.js';

export type ProjectImportConfirmationErrorCode =
  | 'import-cancelled'
  | 'import-destination-exists'
  | 'import-io-failed'
  | 'import-plan-invalid'
  | 'import-published-unverified'
  | 'import-publish-conflict'
  | 'import-source-changed'
  | 'import-staging-conflict';

export class ProjectImportConfirmationError extends Error {
  constructor(readonly code: ProjectImportConfirmationErrorCode) {
    super(code);
    this.name = 'ProjectImportConfirmationError';
  }
}

export interface ProjectImportCorrection {
  readonly artifactType: ProjectImportArtifactType;
  readonly included: boolean;
  readonly order: number;
  readonly sourceRelativePath: string;
  readonly targetRelativePath: string;
  readonly title: string;
}

export interface PrepareProjectImportInput {
  readonly corrections: readonly ProjectImportCorrection[];
  readonly destinationDirectory: string;
  readonly preview: ProjectImportScanResult;
  readonly projectDescription: string | null;
  readonly projectName: string;
  readonly sourceDirectory: string;
}

export interface PreparedProjectImportItem {
  readonly artifactId: ArtifactId;
  readonly artifactType: ProjectImportArtifactType;
  readonly content: string;
  readonly order: number;
  readonly sourceContentHash: ContentHash;
  readonly sourceKind: ProjectImportCandidate['kind'];
  readonly sourceRelativePath: string;
  readonly targetRelativePath: ProjectRelativeMarkdownPath;
  readonly title: string;
  readonly versionId: ArtifactVersionId;
}

export interface PreparedProjectImportPlan {
  readonly attemptId: string;
  readonly createdAt: Timestamp;
  readonly destinationDirectory: string;
  readonly items: readonly PreparedProjectImportItem[];
  readonly project: ReturnType<typeof ProjectSchema.parse>;
  readonly sourceDirectory: string;
  readonly sourceFingerprint: ContentHash;
}

export interface ProjectImportConfirmationResult {
  readonly artifactIds: readonly ArtifactId[];
  readonly projectId: ProjectId;
}

export interface ProjectImportConfirmationRuntime {
  execute(
    plan: PreparedProjectImportPlan,
    options?: { readonly signal?: AbortSignal },
  ): Promise<ProjectImportConfirmationResult>;
  prepare(input: PrepareProjectImportInput): PreparedProjectImportPlan;
}

interface OwnedImportStagingDirectory {
  readonly destinationDirectory: string;
  readonly identity: { readonly device: number; readonly inode: number };
  readonly parentIdentity: { readonly device: number; readonly inode: number };
  readonly path: string;
}

export interface ProjectImportPublishFileSystem {
  create(
    destinationDirectory: string,
    sourceDirectory: string,
    attemptId: string,
  ): OwnedImportStagingDirectory;
  publish(staging: OwnedImportStagingDirectory): void;
  publicationStatus(staging: OwnedImportStagingDirectory): 'conflict' | 'published' | 'staging';
  remove(
    staging: OwnedImportStagingDirectory,
    expectedMarkdownPaths: readonly ProjectRelativeMarkdownPath[],
  ): void;
}

export interface ProjectImportConfirmationDependencies {
  readonly createArtifactId?: () => ArtifactId;
  readonly createArtifactVersionId?: () => ArtifactVersionId;
  readonly createAttemptId?: () => string;
  readonly createProjectId?: () => ProjectId;
  readonly fileSystem?: ProjectImportPublishFileSystem;
  readonly now?: () => string;
  readonly scan: (sourceDirectory: string) => ProjectImportScanResult;
  readonly stores?: {
    create?: (input: CreateWritingProjectStoreInput) => WritingProjectStore;
    open?: (input: OpenWritingProjectStoreInput) => WritingProjectStore;
  };
}

const ARTIFACT_TYPES = {
  'character-notes': BUILTIN_ARTIFACT_TYPES.characterNotes,
  manuscript: BUILTIN_ARTIFACT_TYPES.manuscript,
  outline: BUILTIN_ARTIFACT_TYPES.outline,
  other: BUILTIN_ARTIFACT_TYPES.other,
  research: BUILTIN_ARTIFACT_TYPES.research,
  'world-notes': BUILTIN_ARTIFACT_TYPES.worldNotes,
} as const satisfies Record<
  ProjectImportArtifactType,
  (typeof BUILTIN_ARTIFACT_TYPES)[keyof typeof BUILTIN_ARTIFACT_TYPES]
>;

function fail(code: ProjectImportConfirmationErrorCode): never {
  throw new ProjectImportConfirmationError(code);
}

function entry(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    fail('import-io-failed');
  }
}

function sameIdentity(
  status: Stats,
  expected: { readonly device: number; readonly inode: number },
): boolean {
  return status.dev === expected.device && status.ino === expected.inode;
}

function syncDirectory(path: string): void {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, constants.O_RDONLY);
    fsyncSync(descriptor);
  } catch {
    fail('import-io-failed');
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

function inside(parent: string, candidate: string): boolean {
  const value = relative(parent, candidate);
  return value === '' || (!value.startsWith('..') && !isAbsolute(value));
}

function safeAttemptId(value: string): string {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
    ? value
    : fail('import-plan-invalid');
}

const MAX_CLEANUP_ENTRIES = 10_000;
const MAX_CLEANUP_DEPTH = 24;

function expectedCleanupEntries(markdownPaths: readonly ProjectRelativeMarkdownPath[]): {
  readonly directories: ReadonlySet<string>;
  readonly files: ReadonlySet<string>;
} {
  const directories = new Set(['.writersblock', '.writersblock/backups', '.writersblock/staging']);
  const files = new Set([
    'writersblock.json',
    '.writersblock/project.sqlite3',
    '.writersblock/project.sqlite3-shm',
    '.writersblock/project.sqlite3-wal',
  ]);
  for (const path of markdownPaths) {
    files.add(path);
    const segments = path.split('/');
    segments.pop();
    let directory = '';
    for (const segment of segments) {
      directory = directory === '' ? segment : `${directory}/${segment}`;
      directories.add(directory);
    }
  }
  return { directories, files };
}

function inventoryOwnedStaging(
  staging: OwnedImportStagingDirectory,
  expectedMarkdownPaths: readonly ProjectRelativeMarkdownPath[],
): readonly string[] {
  const expected = expectedCleanupEntries(expectedMarkdownPaths);
  const inventory: string[] = [];
  let seen = 0;
  const walk = (absoluteDirectory: string, relativeDirectory: string, depth: number): void => {
    if (depth > MAX_CLEANUP_DEPTH) fail('import-staging-conflict');
    const before = entry(absoluteDirectory);
    if (
      before === undefined ||
      !before.isDirectory() ||
      before.isSymbolicLink() ||
      before.dev !== staging.identity.device
    ) {
      fail('import-staging-conflict');
    }
    let directory: ReturnType<typeof opendirSync>;
    try {
      directory = opendirSync(absoluteDirectory);
    } catch {
      fail('import-staging-conflict');
    }
    const names: string[] = [];
    try {
      for (;;) {
        const child = directory.readSync();
        if (child === null) break;
        seen += 1;
        if (seen > MAX_CLEANUP_ENTRIES) fail('import-staging-conflict');
        names.push(child.name);
      }
    } finally {
      directory.closeSync();
    }
    names.sort();
    for (const name of names) {
      const relativePath = relativeDirectory === '' ? name : `${relativeDirectory}/${name}`;
      const status = entry(join(absoluteDirectory, name));
      if (
        status === undefined ||
        status.isSymbolicLink() ||
        status.dev !== staging.identity.device
      ) {
        fail('import-staging-conflict');
      }
      if (status.isDirectory()) {
        if (!expected.directories.has(relativePath)) fail('import-staging-conflict');
        inventory.push(`d:${relativePath}:${status.dev}:${status.ino}`);
        walk(join(absoluteDirectory, name), relativePath, depth + 1);
      } else if (status.isFile()) {
        if (status.nlink !== 1 || !expected.files.has(relativePath)) {
          fail('import-staging-conflict');
        }
        inventory.push(
          `f:${relativePath}:${status.dev}:${status.ino}:${status.size}:${status.mtimeMs}:${status.ctimeMs}`,
        );
      } else {
        fail('import-staging-conflict');
      }
    }
    const after = entry(absoluteDirectory);
    if (
      after === undefined ||
      !after.isDirectory() ||
      after.dev !== before.dev ||
      after.ino !== before.ino ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    ) {
      fail('import-staging-conflict');
    }
  };
  walk(staging.path, '', 0);
  return inventory;
}

function ownedPublicationStatus(
  staging: OwnedImportStagingDirectory,
): 'conflict' | 'published' | 'staging' {
  const source = entry(staging.path);
  const destination = entry(staging.destinationDirectory);
  if (
    source === undefined &&
    destination !== undefined &&
    destination.isDirectory() &&
    !destination.isSymbolicLink() &&
    sameIdentity(destination, staging.identity)
  ) {
    return 'published';
  }
  if (
    source !== undefined &&
    source.isDirectory() &&
    !source.isSymbolicLink() &&
    sameIdentity(source, staging.identity) &&
    destination === undefined
  ) {
    return 'staging';
  }
  return 'conflict';
}

export const nodeProjectImportPublishFileSystem: ProjectImportPublishFileSystem = Object.freeze({
  create(destinationDirectory: string, sourceDirectory: string, attemptId: string) {
    const destination = resolve(destinationDirectory);
    const source = resolve(sourceDirectory);
    if (
      !isAbsolute(destinationDirectory) ||
      !isAbsolute(sourceDirectory) ||
      basename(destination).length === 0 ||
      inside(source, destination)
    ) {
      fail('import-plan-invalid');
    }
    if (entry(destination) !== undefined) fail('import-destination-exists');
    const parent = dirname(destination);
    const parentStatus = entry(parent);
    if (
      parentStatus === undefined ||
      !parentStatus.isDirectory() ||
      parentStatus.isSymbolicLink()
    ) {
      fail('import-io-failed');
    }
    let physicalSource: string;
    let physicalParent: string;
    try {
      physicalSource = realpathSync(source);
      physicalParent = realpathSync(parent);
    } catch {
      fail('import-io-failed');
    }
    if (inside(physicalSource, join(physicalParent, basename(destination)))) {
      fail('import-plan-invalid');
    }
    const stagingPath = join(parent, `.writersblock-import-${safeAttemptId(attemptId)}`);
    if (entry(stagingPath) !== undefined) fail('import-staging-conflict');
    try {
      mkdirSync(stagingPath, { mode: 0o700 });
    } catch {
      fail('import-staging-conflict');
    }
    const stagingStatus = entry(stagingPath);
    if (stagingStatus === undefined || !stagingStatus.isDirectory()) {
      fail('import-staging-conflict');
    }
    return {
      destinationDirectory: destination,
      identity: { device: stagingStatus.dev, inode: stagingStatus.ino },
      parentIdentity: { device: parentStatus.dev, inode: parentStatus.ino },
      path: stagingPath,
    };
  },
  publish(staging: OwnedImportStagingDirectory) {
    const parent = dirname(staging.destinationDirectory);
    const parentStatus = entry(parent);
    const stagingStatus = entry(staging.path);
    if (
      parentStatus === undefined ||
      !parentStatus.isDirectory() ||
      !sameIdentity(parentStatus, staging.parentIdentity) ||
      stagingStatus === undefined ||
      !stagingStatus.isDirectory() ||
      !sameIdentity(stagingStatus, staging.identity)
    ) {
      fail('import-publish-conflict');
    }
    if (entry(staging.destinationDirectory) !== undefined) {
      fail('import-destination-exists');
    }
    try {
      renameSync(staging.path, staging.destinationDirectory);
    } catch {
      if (ownedPublicationStatus(staging) === 'published') return;
      fail('import-publish-conflict');
    }
    try {
      syncDirectory(parent);
    } catch {
      // Publication is already the linearization point; keep the complete final project.
    }
  },
  publicationStatus(staging: OwnedImportStagingDirectory) {
    return ownedPublicationStatus(staging);
  },
  remove(
    staging: OwnedImportStagingDirectory,
    expectedMarkdownPaths: readonly ProjectRelativeMarkdownPath[],
  ) {
    const status = entry(staging.path);
    if (status === undefined) return;
    if (
      !status.isDirectory() ||
      status.isSymbolicLink() ||
      !sameIdentity(status, staging.identity)
    ) {
      fail('import-staging-conflict');
    }
    const firstInventory = inventoryOwnedStaging(staging, expectedMarkdownPaths);
    const secondInventory = inventoryOwnedStaging(staging, expectedMarkdownPaths);
    if (JSON.stringify(firstInventory) !== JSON.stringify(secondInventory)) {
      fail('import-staging-conflict');
    }
    try {
      rmSync(staging.path, { recursive: true });
    } catch {
      fail('import-staging-conflict');
    }
    try {
      syncDirectory(dirname(staging.path));
    } catch {
      // Cleanup already completed; a sync failure must not recreate or misclassify staging.
    }
  },
});

export function projectImportScanFingerprint(scan: ProjectImportScanResult): ContentHash {
  return hashContent(
    JSON.stringify({
      candidates: scan.candidates.map(
        ({ artifactType, byteLength, contentHash, kind, relativePath, typeConfidence }) => ({
          artifactType,
          byteLength,
          contentHash,
          kind,
          relativePath,
          typeConfidence,
        }),
      ),
      issues: scan.issues.map(({ code, labels, relativePaths }) => ({
        code,
        labels,
        ...(relativePaths === undefined ? {} : { relativePaths }),
      })),
    }),
  );
}

function correctionMap(
  candidates: readonly ProjectImportCandidate[],
  corrections: readonly ProjectImportCorrection[],
): Map<string, ProjectImportCorrection> {
  if (corrections.length !== candidates.length) fail('import-plan-invalid');
  const candidatesByPath = new Map(
    candidates.map((candidate) => [candidate.relativePath, candidate]),
  );
  const result = new Map<string, ProjectImportCorrection>();
  for (const correction of corrections) {
    if (
      result.has(correction.sourceRelativePath) ||
      !candidatesByPath.has(correction.sourceRelativePath) ||
      typeof correction.included !== 'boolean' ||
      !Number.isSafeInteger(correction.order) ||
      correction.order < 0 ||
      !Object.hasOwn(ARTIFACT_TYPES, correction.artifactType)
    ) {
      fail('import-plan-invalid');
    }
    result.set(correction.sourceRelativePath, correction);
  }
  return result;
}

function validateIncludedCorrections(
  candidates: readonly ProjectImportCandidate[],
  corrections: Map<string, ProjectImportCorrection>,
): Array<{
  readonly candidate: ProjectImportCandidate;
  readonly correction: ProjectImportCorrection;
}> {
  const included = candidates
    .map((candidate) => ({ candidate, correction: corrections.get(candidate.relativePath)! }))
    .filter(({ correction }) => correction.included)
    .sort((left, right) => left.correction.order - right.correction.order);
  if (included.length === 0) fail('import-plan-invalid');
  const pathKeys = new Set<string>();
  for (const [index, value] of included.entries()) {
    if (value.correction.order !== index) fail('import-plan-invalid');
    const path = ProjectRelativeMarkdownPathSchema.safeParse(value.correction.targetRelativePath);
    const title = value.correction.title.trim();
    if (!path.success || title.length === 0 || title.length > 240) fail('import-plan-invalid');
    const key = projectRelativeMarkdownPathKey(path.data);
    if (pathKeys.has(key)) fail('import-plan-invalid');
    pathKeys.add(key);
  }
  return included;
}

function assertNotCancelled(signal?: AbortSignal): void {
  if (signal?.aborted === true) fail('import-cancelled');
}

function assertPlanMatchesScan(
  plan: PreparedProjectImportPlan,
  scan: ProjectImportScanResult,
): void {
  if (plan.items.length === 0) fail('import-plan-invalid');
  const candidates = new Map(
    scan.candidates.map((candidate) => [candidate.relativePath, candidate]),
  );
  const artifactIds = new Set<ArtifactId>();
  const versionIds = new Set<ArtifactVersionId>();
  const sourcePaths = new Set<string>();
  const targetPaths = new Set<string>();
  for (const [index, item] of plan.items.entries()) {
    const candidate = candidates.get(item.sourceRelativePath);
    if (
      item.order !== index ||
      candidate === undefined ||
      candidate.kind !== item.sourceKind ||
      candidate.content !== item.content ||
      candidate.contentHash !== item.sourceContentHash ||
      hashContent(item.content) !== item.sourceContentHash ||
      !Object.hasOwn(ARTIFACT_TYPES, item.artifactType) ||
      item.title.trim().length === 0 ||
      item.title.trim().length > 240 ||
      !ArtifactIdSchema.safeParse(item.artifactId).success ||
      !ArtifactVersionIdSchema.safeParse(item.versionId).success ||
      !ProjectRelativeMarkdownPathSchema.safeParse(item.targetRelativePath).success
    ) {
      fail('import-plan-invalid');
    }
    const targetKey = projectRelativeMarkdownPathKey(item.targetRelativePath);
    if (
      artifactIds.has(item.artifactId) ||
      versionIds.has(item.versionId) ||
      sourcePaths.has(item.sourceRelativePath) ||
      targetPaths.has(targetKey)
    ) {
      fail('import-plan-invalid');
    }
    artifactIds.add(item.artifactId);
    versionIds.add(item.versionId);
    sourcePaths.add(item.sourceRelativePath);
    targetPaths.add(targetKey);
  }
}

export function createProjectImportConfirmationRuntime({
  createArtifactId: nextArtifactId = createArtifactId,
  createArtifactVersionId: nextVersionId = createArtifactVersionId,
  createAttemptId = randomUUID,
  createProjectId: nextProjectId = createProjectId,
  fileSystem = nodeProjectImportPublishFileSystem,
  now = () => new Date().toISOString(),
  scan,
  stores,
}: ProjectImportConfirmationDependencies): ProjectImportConfirmationRuntime {
  const createStore = stores?.create ?? createWritingProjectStore;
  const openStore = stores?.open ?? openWritingProjectStore;
  const preparedPlans = new WeakSet<PreparedProjectImportPlan>();
  return {
    prepare(input) {
      try {
        if (
          !isAbsolute(input.sourceDirectory) ||
          !isAbsolute(input.destinationDirectory) ||
          inside(resolve(input.sourceDirectory), resolve(input.destinationDirectory))
        ) {
          fail('import-plan-invalid');
        }
        let currentScan: ProjectImportScanResult;
        try {
          currentScan = scan(input.sourceDirectory);
        } catch {
          fail('import-source-changed');
        }
        const sourceFingerprint = projectImportScanFingerprint(currentScan);
        if (sourceFingerprint !== projectImportScanFingerprint(input.preview)) {
          fail('import-source-changed');
        }
        if (
          currentScan.candidates.some(
            ({ byteLength, content, contentHash }) =>
              Buffer.byteLength(content) !== byteLength || hashContent(content) !== contentHash,
          )
        ) {
          fail('import-plan-invalid');
        }
        if (
          currentScan.issues.some(({ code }) =>
            [
              'inaccessible-entry',
              'malformed-file',
              'oversize-file',
              'scan-limit-exceeded',
            ].includes(code),
          )
        ) {
          fail('import-plan-invalid');
        }
        const corrections = correctionMap(currentScan.candidates, input.corrections);
        const included = validateIncludedCorrections(currentScan.candidates, corrections);
        const createdAt = TimestampSchema.parse(now());
        const project = Object.freeze(
          ProjectSchema.parse({
            schemaVersion: 1,
            kind: 'project',
            id: ProjectIdSchema.parse(nextProjectId()),
            name: input.projectName,
            description: input.projectDescription,
            createdAt,
            updatedAt: createdAt,
          }),
        );
        const items = included.map(({ candidate, correction }) =>
          Object.freeze({
            artifactId: ArtifactIdSchema.parse(nextArtifactId()),
            artifactType: correction.artifactType,
            content: candidate.content,
            order: correction.order,
            sourceContentHash: candidate.contentHash,
            sourceKind: candidate.kind,
            sourceRelativePath: candidate.relativePath,
            targetRelativePath: ProjectRelativeMarkdownPathSchema.parse(
              correction.targetRelativePath,
            ),
            title: correction.title.trim(),
            versionId: ArtifactVersionIdSchema.parse(nextVersionId()),
          }),
        );
        const plan = Object.freeze({
          attemptId: safeAttemptId(createAttemptId()),
          createdAt,
          destinationDirectory: input.destinationDirectory,
          items: Object.freeze(items),
          project,
          sourceDirectory: input.sourceDirectory,
          sourceFingerprint,
        });
        assertPlanMatchesScan(plan, currentScan);
        preparedPlans.add(plan);
        return plan;
      } catch (error) {
        throw error instanceof ProjectImportConfirmationError
          ? error
          : new ProjectImportConfirmationError('import-plan-invalid');
      }
    },
    async execute(plan, { signal } = {}) {
      if (!preparedPlans.has(plan)) fail('import-plan-invalid');
      assertNotCancelled(signal);
      let current: ProjectImportScanResult;
      try {
        current = scan(plan.sourceDirectory);
      } catch {
        fail('import-source-changed');
      }
      if (projectImportScanFingerprint(current) !== plan.sourceFingerprint) {
        fail('import-source-changed');
      }
      assertPlanMatchesScan(plan, current);
      const staging = fileSystem.create(
        plan.destinationDirectory,
        plan.sourceDirectory,
        plan.attemptId,
      );
      let store: WritingProjectStore | undefined;
      let published = false;
      let cleanupAllowed = true;
      try {
        assertNotCancelled(signal);
        store = createStore({ projectDirectory: staging.path, project: plan.project });
        for (const item of plan.items) {
          assertNotCancelled(signal);
          const version = ArtifactVersionSchema.parse({
            schemaVersion: 1,
            kind: 'artifact-version',
            id: item.versionId,
            projectId: plan.project.id,
            artifactId: item.artifactId,
            ordinal: 1,
            parentVersionId: null,
            content: item.content,
            contentHash: item.sourceContentHash,
            origin: {
              type: 'import',
              sourcePath: item.sourceRelativePath,
              sourceContentHash: item.sourceContentHash,
            },
            createdAt: plan.createdAt,
          });
          const artifact = ArtifactSchema.parse({
            schemaVersion: 1,
            kind: 'artifact',
            id: item.artifactId,
            projectId: plan.project.id,
            artifactType: ARTIFACT_TYPES[item.artifactType],
            title: item.title,
            relativePath: item.targetRelativePath,
            canonicalStatus: 'canonical',
            lifecycleStatus: 'active',
            currentVersionId: item.versionId,
            createdAt: plan.createdAt,
            updatedAt: plan.createdAt,
          });
          await store.createArtifact({ artifact, initialVersion: version });
        }
        assertNotCancelled(signal);
        store.close();
        store = undefined;
        let beforePublish: ProjectImportScanResult;
        try {
          beforePublish = scan(plan.sourceDirectory);
        } catch {
          fail('import-source-changed');
        }
        if (projectImportScanFingerprint(beforePublish) !== plan.sourceFingerprint) {
          fail('import-source-changed');
        }
        assertPlanMatchesScan(plan, beforePublish);
        assertNotCancelled(signal);
        try {
          fileSystem.publish(staging);
          published = true;
        } catch (error) {
          if (fileSystem.publicationStatus(staging) !== 'published') throw error;
          published = true;
        }
        const verified = openStore({ projectDirectory: staging.destinationDirectory });
        try {
          const project = verified.projects.get();
          const artifacts = verified.artifacts.list();
          const artifactsById = new Map(artifacts.map((artifact) => [artifact.id, artifact]));
          if (
            project.schemaVersion !== plan.project.schemaVersion ||
            project.kind !== plan.project.kind ||
            project.id !== plan.project.id ||
            project.name !== plan.project.name ||
            project.description !== plan.project.description ||
            project.createdAt !== plan.project.createdAt ||
            project.updatedAt !== plan.project.updatedAt ||
            verified.reconciliation.status !== 'clean' ||
            artifacts.length !== plan.items.length ||
            plan.items.some((item) => {
              const artifact = artifactsById.get(item.artifactId);
              const version = verified.artifacts.getVersion(item.versionId);
              const versions = verified.artifacts.listVersions(item.artifactId);
              return (
                artifact === undefined ||
                artifact.schemaVersion !== 1 ||
                artifact.kind !== 'artifact' ||
                artifact.projectId !== plan.project.id ||
                artifact.artifactType.key !== ARTIFACT_TYPES[item.artifactType].key ||
                artifact.artifactType.label !== ARTIFACT_TYPES[item.artifactType].label ||
                artifact.title !== item.title ||
                artifact.relativePath !== item.targetRelativePath ||
                artifact.canonicalStatus !== 'canonical' ||
                artifact.lifecycleStatus !== 'active' ||
                artifact.currentVersionId !== item.versionId ||
                artifact.createdAt !== plan.createdAt ||
                artifact.updatedAt !== plan.createdAt ||
                version === undefined ||
                versions.length !== 1 ||
                versions[0]?.id !== item.versionId ||
                version.schemaVersion !== 1 ||
                version.kind !== 'artifact-version' ||
                version.projectId !== plan.project.id ||
                version.artifactId !== item.artifactId ||
                version.ordinal !== 1 ||
                version.parentVersionId !== null ||
                version.content !== item.content ||
                version.contentHash !== item.sourceContentHash ||
                version.origin.type !== 'import' ||
                version.origin.sourcePath !== item.sourceRelativePath ||
                version.origin.sourceContentHash !== item.sourceContentHash ||
                version.createdAt !== plan.createdAt ||
                verified.artifactFiles.get(item.artifactId)?.status !== 'present'
              );
            })
          ) {
            fail('import-io-failed');
          }
        } finally {
          verified.close();
        }
        return Object.freeze({
          artifactIds: Object.freeze(plan.items.map(({ artifactId }) => artifactId)),
          projectId: plan.project.id,
        });
      } catch (error) {
        if (store !== undefined) {
          try {
            store.close();
          } catch {
            cleanupAllowed = false;
          }
        }
        if (published) {
          throw new ProjectImportConfirmationError('import-published-unverified');
        }
        if (!published && cleanupAllowed) {
          try {
            fileSystem.remove(
              staging,
              plan.items.map(({ targetRelativePath }) => targetRelativePath),
            );
          } catch (cleanupError) {
            throw cleanupError instanceof ProjectImportConfirmationError
              ? cleanupError
              : new ProjectImportConfirmationError('import-staging-conflict');
          }
        }
        throw error instanceof ProjectImportConfirmationError
          ? error
          : new ProjectImportConfirmationError('import-io-failed');
      }
    },
  };
}
