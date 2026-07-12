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
import { ProjectStoreError, type WritingProjectStore } from '@writers-block/writing-project-store';

import {
  ActiveManuscriptStateSchema,
  MAX_RENDERER_MANUSCRIPT_CHARACTERS,
  type ActiveManuscriptState,
  type SaveActiveManuscriptValue,
} from '../contracts/manuscript-workspace.js';
import { ProjectSummarySchema, type ProjectSummary } from '../contracts/project-onboarding.js';

export interface ProjectSession {
  activate(store: WritingProjectStore): ProjectSummary;
  close(): void;
  current(): ProjectSummary | undefined;
  hasPendingSave(): boolean;
  readActiveManuscript(): ActiveManuscriptState;
  saveActiveManuscript(input: SaveActiveManuscriptInput): Promise<SaveActiveManuscriptValue>;
  waitForPendingSaves(): Promise<void>;
}

export interface SaveActiveManuscriptInput {
  readonly artifactId: ArtifactId;
  readonly baseVersionId: ArtifactVersionId;
  readonly content: string;
  readonly projectId: ProjectId;
}

export type ProjectSessionSaveErrorCode =
  | 'INTERNAL_ERROR'
  | 'MANUSCRIPT_UNAVAILABLE'
  | 'NO_ACTIVE_PROJECT'
  | 'PROJECT_NEEDS_REVIEW'
  | 'RECOVERY_REQUIRED'
  | 'SAVE_CONFLICT'
  | 'STALE_PROJECT'
  | 'STALE_VERSION';

export class ProjectSessionSaveError extends Error {
  constructor(readonly code: ProjectSessionSaveErrorCode) {
    super(code);
    this.name = 'ProjectSessionSaveError';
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

function readActiveManuscript(store: WritingProjectStore): ActiveManuscriptState {
  const project = store.projects.get();
  const manuscripts = store.artifacts
    .list()
    .filter(
      (artifact) =>
        artifact.artifactType.key === 'manuscript' && artifact.lifecycleStatus === 'active',
    )
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  if (manuscripts.length === 0) {
    return ActiveManuscriptStateSchema.parse({ status: 'no-manuscript' });
  }
  const availability = new Map(
    store.artifactFiles.list().map((state) => [state.artifactId, state.status]),
  );
  const selected = manuscripts[0];
  const fileAvailability = availability.get(selected.id);
  if (fileAvailability === undefined)
    throw new Error('Active manuscript file state is unavailable.');
  const version = store.artifacts.getVersion(selected.currentVersionId);
  if (version === undefined) throw new Error('Active manuscript version is unavailable.');
  const projectState = store.reconciliation.status === 'needs-review' ? 'needs-review' : 'ready';
  if (version.content.length > MAX_RENDERER_MANUSCRIPT_CHARACTERS) {
    return ActiveManuscriptStateSchema.parse({
      artifactId: selected.id,
      availability: fileAvailability,
      projectId: project.id,
      projectState,
      status: 'too-large',
      title: selected.title,
      versionId: version.id,
    });
  }
  return ActiveManuscriptStateSchema.parse({
    artifactId: selected.id,
    availability: fileAvailability,
    content: version.content,
    projectId: project.id,
    projectState,
    status: 'ready',
    title: selected.title,
    versionId: version.id,
  });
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
    current() {
      return active === undefined ? undefined : summarize(active);
    },
    hasPendingSave() {
      return pendingSaves.size > 0;
    },
    readActiveManuscript() {
      return active === undefined
        ? ActiveManuscriptStateSchema.parse({ status: 'no-project' })
        : readActiveManuscript(active);
    },
    async saveActiveManuscript(input) {
      const store = active;
      if (store === undefined) throw new ProjectSessionSaveError('NO_ACTIVE_PROJECT');
      const project = store.projects.get();
      if (project.id !== input.projectId) throw new ProjectSessionSaveError('STALE_PROJECT');
      if (store.reconciliation.status === 'needs-review') {
        throw new ProjectSessionSaveError('PROJECT_NEEDS_REVIEW');
      }
      const artifact = store.artifacts.get(input.artifactId);
      if (
        artifact === undefined ||
        artifact.artifactType.key !== 'manuscript' ||
        artifact.lifecycleStatus !== 'active'
      ) {
        throw new ProjectSessionSaveError('MANUSCRIPT_UNAVAILABLE');
      }
      if (store.artifactFiles.get(artifact.id)?.status !== 'present') {
        throw new ProjectSessionSaveError('MANUSCRIPT_UNAVAILABLE');
      }
      if (artifact.currentVersionId !== input.baseVersionId) {
        throw new ProjectSessionSaveError('STALE_VERSION');
      }
      const currentVersion = store.artifacts.getVersion(input.baseVersionId);
      if (currentVersion === undefined || currentVersion.artifactId !== artifact.id) {
        throw new ProjectSessionSaveError('STALE_VERSION');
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
            throw new ProjectSessionSaveError('PROJECT_NEEDS_REVIEW');
          }
          if (error.code === 'write-conflict') {
            throw new ProjectSessionSaveError('SAVE_CONFLICT');
          }
          if (error.code === 'store-recovery-required') {
            throw new ProjectSessionSaveError('RECOVERY_REQUIRED');
          }
        }
        throw new ProjectSessionSaveError('INTERNAL_ERROR');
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
