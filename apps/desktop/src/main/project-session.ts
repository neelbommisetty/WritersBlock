import type { WritingProjectStore } from '@writers-block/writing-project-store';

import { ProjectSummarySchema, type ProjectSummary } from '../contracts/project-onboarding.js';

export interface ProjectSession {
  activate(store: WritingProjectStore): ProjectSummary;
  close(): void;
  current(): ProjectSummary | undefined;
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
  };
}
