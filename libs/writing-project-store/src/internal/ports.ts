import type { DatabaseSync } from 'node:sqlite';

import type {
  ArtifactId,
  ArtifactVersionId,
  Timestamp,
} from '@writers-block/writing-project-domain';

export interface ProjectFileSystem {
  entryKind(path: string): 'directory' | 'file' | 'missing' | 'other';
  exists(path: string): boolean;
  makeDirectory(path: string): void;
  listDirectory(path: string): readonly string[];
  readUtf8(path: string): string;
  writeUtf8Exclusive(path: string, content: string): void;
  rename(source: string, target: string): void;
  remove(path: string): void;
  syncFile(path: string): void;
  syncDirectory(path: string): void;
}

export type ArtifactWritePhase =
  | 'staged'
  | 'intent-committed'
  | 'markdown-promoted'
  | 'intent-promoted'
  | 'finalized';

export interface ProjectDatabaseFactory {
  open(path: string): DatabaseSync;
}

export interface ReconciliationDependencies {
  readonly now: () => Timestamp;
  readonly createArtifactId: () => ArtifactId;
  readonly createArtifactVersionId: () => ArtifactVersionId;
}

export interface ProjectStoreDependencies {
  readonly fileSystem: ProjectFileSystem;
  readonly databases: ProjectDatabaseFactory;
  readonly reconciliation: ReconciliationDependencies;
  readonly completedWritePhase?: (phase: ArtifactWritePhase) => void;
}
