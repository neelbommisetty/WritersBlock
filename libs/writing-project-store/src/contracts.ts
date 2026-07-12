import type {
  Artifact,
  ArtifactId,
  ArtifactVersion,
  ArtifactVersionId,
  ProjectRelativeMarkdownPath,
  Project,
  Timestamp,
  WritingProjectGraph,
} from '@writers-block/writing-project-domain';
import { TimestampSchema } from '@writers-block/writing-project-domain';
import { z } from 'zod';

import type { ProjectManifest } from './manifest.js';

export const ProjectBackupIdSchema = z
  .string()
  .regex(/^[0-9a-f]{32}$/u)
  .brand<'ProjectBackupId'>();

export type ProjectBackupId = z.infer<typeof ProjectBackupIdSchema>;

export const ProjectRecoveryAttemptIdSchema = z
  .string()
  .regex(/^[0-9a-f]{32}$/u)
  .brand<'ProjectRecoveryAttemptId'>();

export type ProjectRecoveryAttemptId = z.infer<typeof ProjectRecoveryAttemptIdSchema>;

/** Verified backup inventory metadata. Paths and content hashes remain private to the store. */
export const ProjectBackupSummarySchema = z
  .object({
    id: ProjectBackupIdSchema,
    schemaVersion: z.number().int().positive(),
    storeRevision: z.number().int().nonnegative(),
    byteSize: z.number().int().positive(),
    createdAt: TimestampSchema,
    verifiedAt: TimestampSchema,
  })
  .strict();

export type ProjectBackupSummary = z.infer<typeof ProjectBackupSummarySchema>;

/** Independently verified recovery metadata; local paths and checksums remain private. */
export const ProjectBackupCandidateSummarySchema = z
  .object({
    id: ProjectBackupIdSchema,
    schemaVersion: z.number().int().positive(),
    storeRevision: z.number().int().nonnegative(),
    byteSize: z.number().int().positive(),
  })
  .strict();

export type ProjectBackupCandidateSummary = z.infer<typeof ProjectBackupCandidateSummarySchema>;

export type ProjectBackupSelectionResult =
  | { readonly status: 'selected'; readonly backup: ProjectBackupCandidateSummary }
  | {
      readonly status: 'ambiguous';
      readonly backups: readonly [
        ProjectBackupCandidateSummary,
        ProjectBackupCandidateSummary,
        ...ProjectBackupCandidateSummary[],
      ];
    }
  | { readonly status: 'invalid' | 'newer' | 'unavailable' };

export interface ProjectBackupRestoreResult {
  readonly status: 'restored';
  readonly attemptId: ProjectRecoveryAttemptId;
  readonly backup: ProjectBackupCandidateSummary;
  readonly primaryPreserved: boolean;
}

export type ProjectStoreStartupStatus =
  | { readonly status: 'normal' }
  | {
      readonly status: 'restored';
      readonly backupId: ProjectBackupId;
      readonly primaryPreserved: boolean;
    };

export interface ProjectRepository {
  get(): Project;
}

export interface ArtifactRepository {
  get(id: ArtifactId): Artifact | undefined;
  list(): readonly Artifact[];
  getVersion(id: ArtifactVersionId): ArtifactVersion | undefined;
  listVersions(artifactId: ArtifactId): readonly ArtifactVersion[];
}

export type ArtifactFileAvailabilityStatus = 'missing' | 'present';

export interface ArtifactFileAvailability {
  readonly artifactId: ArtifactId;
  readonly status: ArtifactFileAvailabilityStatus;
  readonly changedAt: Timestamp;
}

export interface ArtifactFileAvailabilityRepository {
  get(artifactId: ArtifactId): ArtifactFileAvailability | undefined;
  list(): readonly ArtifactFileAvailability[];
}

declare const projectObservedRelativePathBrand: unique symbol;

/** A bounded, normalized project-relative path validated by the store scanner. */
export type ProjectObservedRelativePath = string & {
  readonly [projectObservedRelativePathBrand]: true;
};

export type ProjectReconciliationChange =
  | {
      readonly kind: 'addition';
      readonly artifactId: ArtifactId;
      readonly relativePath: ProjectRelativeMarkdownPath;
      readonly versionId: ArtifactVersionId;
    }
  | {
      readonly kind: 'external-edit';
      readonly artifactId: ArtifactId;
      readonly relativePath: ProjectRelativeMarkdownPath;
      readonly previousVersionId: ArtifactVersionId;
      readonly versionId: ArtifactVersionId;
    }
  | {
      readonly kind: 'became-missing' | 'became-present';
      readonly artifactId: ArtifactId;
      readonly relativePath: ProjectRelativeMarkdownPath;
    }
  | {
      readonly kind: 'path-changed';
      readonly artifactId: ArtifactId;
      readonly previousRelativePath: ProjectRelativeMarkdownPath;
      readonly relativePath: ProjectRelativeMarkdownPath;
    };

export type ProjectReconciliationIssueCode =
  | 'ambiguous-rename'
  | 'file-inaccessible'
  | 'filesystem-changed'
  | 'invalid-utf8'
  | 'portable-path-collision'
  | 'scan-limit-exceeded'
  | 'plain-text-requires-import'
  | 'unsafe-entry';

/** Bounded review evidence. Unsafe raw paths and I/O details are intentionally excluded. */
export interface ProjectReconciliationIssue {
  readonly code: ProjectReconciliationIssueCode;
  readonly artifactIds: readonly ArtifactId[];
  readonly relativePaths: readonly ProjectObservedRelativePath[];
}

export type ProjectReconciliationResult =
  | {
      readonly status: 'clean';
      readonly changes: readonly [];
      readonly issues: readonly [];
    }
  | {
      readonly status: 'reconciled';
      readonly changes: readonly [ProjectReconciliationChange, ...ProjectReconciliationChange[]];
      readonly issues: readonly [];
    }
  | {
      readonly status: 'needs-review';
      readonly changes: readonly [];
      readonly issues: readonly [ProjectReconciliationIssue, ...ProjectReconciliationIssue[]];
    };

export interface WritingProjectStore {
  readonly manifest: ProjectManifest;
  readonly startup: ProjectStoreStartupStatus;
  readonly storeRevision: number;
  readonly reconciliation: ProjectReconciliationResult;
  readonly projects: ProjectRepository;
  readonly artifacts: ArtifactRepository;
  readonly artifactFiles: ArtifactFileAvailabilityRepository;
  readGraph(): WritingProjectGraph;
  createBackup(): Promise<ProjectBackupSummary>;
  createArtifact(command: CreateArtifactCommand): Promise<void>;
  commitArtifactVersion(command: CommitArtifactVersionCommand): Promise<void>;
  close(): void;
}

export interface CreateArtifactCommand {
  readonly artifact: Artifact;
  readonly initialVersion: ArtifactVersion;
}

export interface CommitArtifactVersionCommand {
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
}

export interface CreateWritingProjectStoreInput {
  readonly projectDirectory: string;
  readonly project: Project;
}

export interface OpenWritingProjectStoreInput {
  readonly projectDirectory: string;
}
