import type { DatabaseSync } from 'node:sqlite';

import type {
  ArtifactId,
  ArtifactVersionId,
  ContentHash,
  ProjectRelativeMarkdownPath,
  Timestamp,
} from '@writers-block/writing-project-domain';

import type {
  ProjectBackupId,
  ProjectObservedRelativePath,
  ProjectReconciliationIssue,
} from '../contracts.js';

export interface ProjectFileSystem {
  entryKind(path: string): 'directory' | 'file' | 'missing' | 'other';
  exists(path: string): boolean;
  makeDirectory(path: string): void;
  makeDirectoryExclusive(path: string): void;
  listDirectory(path: string): readonly string[];
  listDirectoryBounded(
    path: string,
    maxEntries: number,
  ): { readonly entries: readonly string[]; readonly overflow: boolean };
  ownedRegularFileSize(path: string): number | undefined;
  readUtf8(path: string): string;
  writeUtf8Exclusive(path: string, content: string): void;
  rename(source: string, target: string): void;
  promoteFileExclusive(source: string, target: string, expected: OwnedFileIdentity): void;
  remove(path: string): void;
  removeOwnedFile(path: string, expected: OwnedFileIdentity): boolean;
  removeDirectory(path: string): void;
  syncFile(path: string): void;
  syncDirectory(path: string): void;
}

export interface OwnedFileIdentity {
  readonly device: number;
  readonly inode: number;
  readonly byteSize: number;
}

export type ArtifactWritePhase =
  | 'staged'
  | 'intent-committed'
  | 'markdown-promoted'
  | 'intent-promoted'
  | 'finalized';

export type ProjectBackupPhase =
  | 'checkpoint-completed'
  | 'snapshot-created'
  | 'snapshot-synced'
  | 'snapshot-hashed'
  | 'snapshot-verified'
  | 'snapshot-promoted'
  | 'backup-directory-synced'
  | 'inventory-committed'
  | 'retention-pruned';

export interface ProjectBackupDependencies {
  readonly now: () => Timestamp;
  readonly createBackupId: () => ProjectBackupId;
  readonly completedPhase?: (phase: ProjectBackupPhase) => void;
}

export interface ProjectDatabaseFactory {
  open(path: string): DatabaseSync;
  openReadOnly(path: string): DatabaseSync;
}

export interface ProjectFileScanLimits {
  readonly maxDepth: number;
  readonly maxEntries: number;
  readonly maxFileBytes: number;
  readonly maxTotalBytes: number;
}

export interface ProjectMarkdownObservation {
  readonly relativePath: ProjectRelativeMarkdownPath;
  readonly observedPath: ProjectObservedRelativePath;
  readonly content: string;
  readonly contentHash: ContentHash;
  readonly byteLength: number;
}

export interface ProjectFileScanResult {
  readonly markdownFiles: readonly ProjectMarkdownObservation[];
  readonly issues: readonly ProjectReconciliationIssue[];
}

export interface ProjectFileScanner {
  scan(projectRoot: string, limits?: Partial<ProjectFileScanLimits>): ProjectFileScanResult;
}

export interface ReconciliationDependencies {
  readonly now: () => Timestamp;
  readonly createArtifactId: () => ArtifactId;
  readonly createArtifactVersionId: () => ArtifactVersionId;
}

export interface ProjectStoreDependencies {
  readonly fileSystem: ProjectFileSystem;
  readonly projectFiles: ProjectFileScanner;
  readonly databases: ProjectDatabaseFactory;
  readonly backup: ProjectBackupDependencies;
  readonly reconciliation: ReconciliationDependencies;
  readonly completedWritePhase?: (phase: ArtifactWritePhase) => void;
}
