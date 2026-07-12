import type {
  Artifact,
  ArtifactId,
  ArtifactVersion,
  ArtifactVersionId,
  Project,
  WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import type { ProjectManifest } from './manifest.js';

export interface ProjectRepository {
  get(): Project;
}

export interface ArtifactRepository {
  get(id: ArtifactId): Artifact | undefined;
  list(): readonly Artifact[];
  getVersion(id: ArtifactVersionId): ArtifactVersion | undefined;
  listVersions(artifactId: ArtifactId): readonly ArtifactVersion[];
}

export interface WritingProjectStore {
  readonly manifest: ProjectManifest;
  readonly projects: ProjectRepository;
  readonly artifacts: ArtifactRepository;
  readGraph(): WritingProjectGraph;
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
