import {
  ArtifactSchema,
  ArtifactVersionSchema,
  TimestampSchema,
  createArtifactVersionId,
  hashContent,
  type ArtifactId,
  type ArtifactVersionId,
  type ProjectId,
} from '@writers-block/writing-project-domain';
import {
  ProjectStoreError,
  type RecordAgentExchangeCommand,
  type WritingProjectStore,
} from '@writers-block/writing-project-store';

import {
  ArtifactSnapshotSchema,
  MAX_RENDERER_ARTIFACT_CHARACTERS,
  ProjectArtifactInventoryStateSchema,
  type ArtifactSnapshot,
  type ProjectArtifactInventoryState,
  type SaveArtifactValue,
} from '../contracts/artifact-workspace.js';
import { ProjectSummarySchema, type ProjectSummary } from '../contracts/project-onboarding.js';
import { createProjectReadTools, type ProjectReadTools } from './agent-tools/project-read-tools.js';

export interface ProjectSession {
  activate(store: WritingProjectStore): ProjectSummary;
  close(): void;
  createProjectReadTools(projectId: ProjectId): ProjectReadTools;
  current(): ProjectSummary | undefined;
  hasPendingSave(): boolean;
  listProjectArtifacts(): ProjectArtifactInventoryState;
  recordAgentExchange(projectId: ProjectId, command: RecordAgentExchangeCommand): Promise<void>;
  readArtifact(input: ReadArtifactInput): ArtifactSnapshot;
  saveArtifact(input: SaveArtifactInput): Promise<SaveArtifactValue>;
  waitForPendingSaves(): Promise<void>;
}

export interface ReadArtifactInput {
  readonly artifactId: ArtifactId;
  readonly projectId: ProjectId;
}

export interface SaveArtifactInput extends ReadArtifactInput {
  readonly baseVersionId: ArtifactVersionId;
  readonly content: string;
}

export type ProjectSessionArtifactErrorCode =
  | 'ARTIFACT_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'NO_ACTIVE_PROJECT'
  | 'PROJECT_NEEDS_REVIEW'
  | 'RECOVERY_REQUIRED'
  | 'SAVE_CONFLICT'
  | 'STALE_PROJECT'
  | 'STALE_VERSION';

export class ProjectSessionArtifactError extends Error {
  constructor(readonly code: ProjectSessionArtifactErrorCode) {
    super(code);
    this.name = 'ProjectSessionArtifactError';
  }
}

export interface ProjectSessionDependencies {
  readonly nextVersionId?: () => ArtifactVersionId;
  readonly now?: () => string;
}

function summarize(store: WritingProjectStore): ProjectSummary {
  const project = store.projects.get();
  return ProjectSummarySchema.parse({
    artifactCount: store.artifacts.list().length,
    description: project.description,
    id: project.id,
    missingArtifactCount: store.artifactFiles.list().filter(({ status }) => status === 'missing')
      .length,
    name: project.name,
    reconciliationStatus: store.reconciliation.status,
    startupStatus: store.startup.status,
    updatedAt: project.updatedAt,
  });
}

function projectState(store: WritingProjectStore): 'needs-review' | 'ready' {
  return store.reconciliation.status === 'needs-review' ? 'needs-review' : 'ready';
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function listProjectArtifacts(store: WritingProjectStore): ProjectArtifactInventoryState {
  const project = store.projects.get();
  const availability = new Map(
    store.artifactFiles.list().map((state) => [state.artifactId, state.status]),
  );
  const artifacts = store.artifacts
    .list()
    .filter((artifact) => artifact.lifecycleStatus === 'active')
    .sort(
      (left, right) =>
        compareText(left.artifactType.key, right.artifactType.key) ||
        compareText(left.title, right.title) ||
        compareText(left.id, right.id),
    )
    .map((artifact) => {
      const fileAvailability = availability.get(artifact.id);
      if (fileAvailability === undefined) throw new Error('Artifact file state is unavailable.');
      return {
        artifactId: artifact.id,
        artifactType: artifact.artifactType,
        availability: fileAvailability,
        title: artifact.title,
      };
    });
  return ProjectArtifactInventoryStateSchema.parse({
    artifacts,
    projectId: project.id,
    projectState: projectState(store),
    status: 'ready',
  });
}

function readArtifact(store: WritingProjectStore, input: ReadArtifactInput): ArtifactSnapshot {
  const project = store.projects.get();
  if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
  const artifact = store.artifacts.get(input.artifactId);
  if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
    throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
  }
  const fileAvailability = store.artifactFiles.get(artifact.id)?.status;
  if (fileAvailability === undefined) throw new Error('Artifact file state is unavailable.');
  const version = store.artifacts.getVersion(artifact.currentVersionId);
  if (version === undefined || version.artifactId !== artifact.id) {
    throw new Error('Artifact version is unavailable.');
  }
  const identity = {
    artifactId: artifact.id,
    artifactType: artifact.artifactType,
    availability: fileAvailability,
    projectId: project.id,
    projectState: projectState(store),
    title: artifact.title,
    versionId: version.id,
  };
  if (version.content.length > MAX_RENDERER_ARTIFACT_CHARACTERS) {
    return ArtifactSnapshotSchema.parse({ ...identity, status: 'too-large' });
  }
  return ArtifactSnapshotSchema.parse({ ...identity, content: version.content, status: 'ready' });
}

export function createProjectSession({
  nextVersionId = createArtifactVersionId,
  now = () => new Date().toISOString(),
}: ProjectSessionDependencies = {}): ProjectSession {
  let active: WritingProjectStore | undefined;
  const pendingClose = new Set<WritingProjectStore>();
  const pendingSaves = new Set<Promise<void>>();

  const closeRejected = (store: WritingProjectStore): void => {
    try {
      store.close();
    } catch {
      pendingClose.add(store);
    }
  };

  return {
    activate(store) {
      pendingClose.delete(store);
      let summary: ProjectSummary;
      try {
        summary = summarize(store);
      } catch (error) {
        if (store !== active) closeRejected(store);
        throw error;
      }
      if (store === active) return summary;
      if (active !== undefined) {
        try {
          active.close();
        } catch (error) {
          closeRejected(store);
          throw error;
        }
      }
      active = store;
      return summary;
    },
    close() {
      let firstFailure: unknown;
      if (active !== undefined) {
        try {
          active.close();
          active = undefined;
        } catch (error) {
          firstFailure = error;
        }
      }
      for (const store of pendingClose) {
        try {
          store.close();
          pendingClose.delete(store);
        } catch (error) {
          firstFailure ??= error;
        }
      }
      if (firstFailure instanceof Error) throw firstFailure;
      if (firstFailure !== undefined) throw new Error('Project session close failed.');
    },
    createProjectReadTools(projectId) {
      return createProjectReadTools({ getActiveStore: () => active, projectId });
    },
    current() {
      return active === undefined ? undefined : summarize(active);
    },
    hasPendingSave() {
      return pendingSaves.size > 0;
    },
    listProjectArtifacts() {
      return active === undefined
        ? ProjectArtifactInventoryStateSchema.parse({ status: 'no-project' })
        : listProjectArtifacts(active);
    },
    async recordAgentExchange(projectId, command) {
      const store = active;
      if (store === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      if (store.projects.get().id !== projectId) {
        throw new ProjectSessionArtifactError('STALE_PROJECT');
      }
      const write = store.recordAgentExchange(command);
      pendingSaves.add(write);
      try {
        await write;
      } finally {
        pendingSaves.delete(write);
      }
    },
    readArtifact(input) {
      if (active === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      return readArtifact(active, input);
    },
    async saveArtifact(input) {
      const store = active;
      if (store === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      const project = store.projects.get();
      if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
      if (store.reconciliation.status === 'needs-review') {
        throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
      }
      const artifact = store.artifacts.get(input.artifactId);
      if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
        throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
      }
      if (store.artifactFiles.get(artifact.id)?.status !== 'present') {
        throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
      }
      if (artifact.currentVersionId !== input.baseVersionId) {
        throw new ProjectSessionArtifactError('STALE_VERSION');
      }
      const currentVersion = store.artifacts.getVersion(input.baseVersionId);
      if (currentVersion === undefined || currentVersion.artifactId !== artifact.id) {
        throw new ProjectSessionArtifactError('STALE_VERSION');
      }
      if (currentVersion.content === input.content) {
        return {
          artifactId: artifact.id,
          projectId: project.id,
          savedAt: currentVersion.createdAt,
          status: 'unchanged',
          versionId: currentVersion.id,
        };
      }

      const candidateTimestamp = TimestampSchema.parse(now());
      const savedAt =
        candidateTimestamp < artifact.updatedAt ? artifact.updatedAt : candidateTimestamp;
      const versionId = nextVersionId();
      const version = ArtifactVersionSchema.parse({
        ...currentVersion,
        content: input.content,
        contentHash: hashContent(input.content),
        createdAt: savedAt,
        id: versionId,
        ordinal: currentVersion.ordinal + 1,
        origin: { type: 'writer-edit' },
        parentVersionId: currentVersion.id,
      });
      const nextArtifact = ArtifactSchema.parse({
        ...artifact,
        currentVersionId: version.id,
        updatedAt: savedAt,
      });
      const commit = store.commitArtifactVersion({ artifact: nextArtifact, version });
      pendingSaves.add(commit);
      try {
        await commit;
      } catch (error) {
        if (error instanceof ProjectStoreError) {
          if (error.code === 'reconciliation-required') {
            throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
          }
          if (error.code === 'write-conflict') {
            throw new ProjectSessionArtifactError('SAVE_CONFLICT');
          }
          if (error.code === 'store-recovery-required') {
            throw new ProjectSessionArtifactError('RECOVERY_REQUIRED');
          }
        }
        throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      } finally {
        pendingSaves.delete(commit);
      }
      return {
        artifactId: nextArtifact.id,
        projectId: project.id,
        savedAt,
        status: 'saved',
        versionId: version.id,
      };
    },
    async waitForPendingSaves() {
      await Promise.all([...pendingSaves]);
    },
  };
}
