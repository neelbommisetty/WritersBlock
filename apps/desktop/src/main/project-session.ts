import type { WritingProjectStore } from '@writers-block/writing-project-store';

import {
  ActiveManuscriptStateSchema,
  MAX_RENDERER_MANUSCRIPT_CHARACTERS,
  type ActiveManuscriptState,
} from '../contracts/manuscript-workspace.js';
import { ProjectSummarySchema, type ProjectSummary } from '../contracts/project-onboarding.js';

export interface ProjectSession {
  activate(store: WritingProjectStore): ProjectSummary;
  close(): void;
  current(): ProjectSummary | undefined;
  readActiveManuscript(): ActiveManuscriptState;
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

export function createProjectSession(): ProjectSession {
  let active: WritingProjectStore | undefined;
  const pendingClose = new Set<WritingProjectStore>();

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
    readActiveManuscript() {
      return active === undefined
        ? ActiveManuscriptStateSchema.parse({ status: 'no-project' })
        : readActiveManuscript(active);
    },
  };
}
