import type {
  Artifact,
  ArtifactId,
  ArtifactVersion,
  ArtifactVersionId,
  DecisionId,
  AgentRun,
  Conversation,
  Message,
  ProjectRelativeMarkdownPath,
  Project,
  RevisionProposal,
  RevisionProposalId,
  Timestamp,
  WritingProjectGraph,
} from '@writers-block/writing-project-domain';
import {
  ArtifactIdSchema,
  ArtifactVersionIdSchema,
  TimestampSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import type { ProjectManifest } from './manifest.js';

export const ProjectBackupIdSchema = z
  .string()
  .regex(/^[0-9a-f]{32}$/u)
  .brand<'ProjectBackupId'>();

export type ProjectBackupId = z.infer<typeof ProjectBackupIdSchema>;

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

export const ArtifactSearchInputSchema = z
  .object({
    artifactTypeKey: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)
      .optional(),
    limit: z.number().int().positive().max(20).optional(),
    query: z.string().trim().min(1).max(256),
  })
  .strict();

export const ArtifactSearchHitSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

export type ArtifactSearchInput = z.infer<typeof ArtifactSearchInputSchema>;
export type ArtifactSearchHit = z.infer<typeof ArtifactSearchHitSchema>;

export interface ArtifactSearchRepository {
  search(input: ArtifactSearchInput): readonly ArtifactSearchHit[];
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
  readonly artifactSearch: ArtifactSearchRepository;
  readonly artifactFiles: ArtifactFileAvailabilityRepository;
  readGraph(): WritingProjectGraph;
  createBackup(): Promise<ProjectBackupSummary>;
  createArtifact(command: CreateArtifactCommand): Promise<void>;
  commitArtifactVersion(command: CommitArtifactVersionCommand): Promise<void>;
  recordAgentExchange(command: RecordAgentExchangeCommand): Promise<void>;
  acceptRevisionProposal(command: AcceptRevisionProposalCommand): Promise<void>;
  rejectRevisionProposal(command: RejectRevisionProposalCommand): Promise<void>;
  restoreArtifactVersion(command: RestoreArtifactVersionCommand): Promise<void>;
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

/**
 * Atomically records one completed MVP interaction. Active run lifecycle and
 * multi-turn conversation updates intentionally remain outside this command.
 */
export interface RecordAgentExchangeCommand {
  readonly conversation: Conversation;
  readonly instructionMessage: Message;
  readonly run: AgentRun;
  readonly assistantMessage: Message;
  readonly revisionProposal?: RevisionProposal;
}

export interface AcceptRevisionProposalCommand {
  readonly proposalId: RevisionProposalId;
  readonly decisionId: DecisionId;
  readonly resultVersionId: ArtifactVersionId;
  readonly decidedAt: Timestamp;
}

export interface RejectRevisionProposalCommand {
  readonly proposalId: RevisionProposalId;
  readonly decisionId: DecisionId;
  readonly reason: string | null;
  readonly decidedAt: Timestamp;
}

export interface RestoreArtifactVersionCommand {
  readonly artifactId: ArtifactId;
  readonly sourceVersionId: ArtifactVersionId;
  readonly expectedCurrentVersionId: ArtifactVersionId;
  readonly decisionId: DecisionId;
  readonly resultVersionId: ArtifactVersionId;
  readonly restoredAt: Timestamp;
}

export interface CreateWritingProjectStoreInput {
  readonly projectDirectory: string;
  readonly project: Project;
}

export interface OpenWritingProjectStoreInput {
  readonly projectDirectory: string;
}
