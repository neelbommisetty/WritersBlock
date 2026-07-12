import { lstatSync, readdirSync } from 'node:fs';

import {
  ProjectSchema,
  TimestampSchema,
  createProjectId,
  type ProjectId,
} from '@writers-block/writing-project-domain';
import {
  ProjectStoreError,
  createWritingProjectStore,
  openWritingProjectStore,
  type WritingProjectStore,
} from '@writers-block/writing-project-store';

import type { OnboardingError, ProjectSummary } from '../contracts/project-onboarding.js';
import type { DesktopOperationalRecorder } from './instrumentation/index.js';
import type { ProjectSession } from './project-session.js';
import type { RecentProjectRepository } from './recent-projects.js';

export class ProjectLifecycleError extends Error {
  constructor(
    readonly code: OnboardingError['code'],
    readonly recoveryAction: OnboardingError['recoveryAction'],
  ) {
    super(code);
    this.name = 'ProjectLifecycleError';
  }
}

export interface CreateProjectInput {
  readonly description: string | null;
  readonly directoryPath: string;
  readonly name: string;
}

export interface ProjectLifecycleService {
  activateImported(projectDirectory: string): ProjectSummary;
  close(): void;
  create(input: CreateProjectInput): ProjectSummary;
  open(directoryPath: string): ProjectSummary;
  openRecent(): ProjectSummary | undefined;
}

export interface ProjectDirectoryInspector {
  assertEmptyDirectory(directoryPath: string): void;
}

export interface ProjectLifecycleServiceDependencies {
  readonly createProjectId?: () => ProjectId;
  readonly directories?: ProjectDirectoryInspector;
  readonly events?: Pick<DesktopOperationalRecorder, 'beginProject'>;
  readonly now?: () => string;
  readonly recentProjects: RecentProjectRepository;
  readonly session: ProjectSession;
  readonly stores?: {
    create(input: {
      readonly projectDirectory: string;
      readonly project: ReturnType<typeof ProjectSchema.parse>;
    }): WritingProjectStore;
    open(input: { readonly projectDirectory: string }): WritingProjectStore;
  };
}

export const nodeProjectDirectoryInspector: ProjectDirectoryInspector = Object.freeze({
  assertEmptyDirectory(directoryPath: string) {
    try {
      const status = lstatSync(directoryPath);
      if (!status.isDirectory() || status.isSymbolicLink()) {
        throw new ProjectLifecycleError('DIRECTORY_UNAVAILABLE', 'choose-another-folder');
      }
      if (readdirSync(directoryPath).length !== 0) {
        throw new ProjectLifecycleError('DESTINATION_EXISTS', 'choose-another-folder');
      }
    } catch (error) {
      if (error instanceof ProjectLifecycleError) throw error;
      throw new ProjectLifecycleError('DIRECTORY_UNAVAILABLE', 'choose-another-folder');
    }
  },
});

function mapStoreError(error: unknown): ProjectLifecycleError {
  if (error instanceof ProjectLifecycleError) return error;
  if (!(error instanceof ProjectStoreError)) {
    return new ProjectLifecycleError('INTERNAL_ERROR', 'retry');
  }
  switch (error.code) {
    case 'project-already-exists':
      return new ProjectLifecycleError('DESTINATION_EXISTS', 'choose-another-folder');
    case 'project-not-found':
    case 'project-path-invalid':
    case 'search-query-invalid':
    case 'store-invalid':
      return new ProjectLifecycleError('PROJECT_INVALID', 'choose-another-folder');
    case 'store-version-newer':
      return new ProjectLifecycleError('PROJECT_NEWER', 'update-app');
    case 'store-busy':
    case 'store-locked':
      return new ProjectLifecycleError('PROJECT_LOCKED', 'retry');
    case 'store-corrupt':
    case 'store-recovery-required':
      return new ProjectLifecycleError('PROJECT_CORRUPT', 'review-files');
    case 'reconciliation-required':
    case 'write-conflict':
      return new ProjectLifecycleError('IMPORT_CONFLICT', 'review-files');
    case 'store-closed':
    case 'store-io-failed':
      return new ProjectLifecycleError('DIRECTORY_UNAVAILABLE', 'retry');
  }
}

export function createProjectLifecycleService({
  createProjectId: nextProjectId = createProjectId,
  directories = nodeProjectDirectoryInspector,
  events,
  now = () => new Date().toISOString(),
  recentProjects,
  session,
  stores = {
    create: createWritingProjectStore,
    open: openWritingProjectStore,
  },
}: ProjectLifecycleServiceDependencies): ProjectLifecycleService {
  const remember = (directoryPath: string): void => {
    try {
      recentProjects.save(directoryPath);
    } catch {
      try {
        recentProjects.clear();
      } catch {
        // A project remains usable when the optional recent-project convenience cannot persist.
      }
    }
  };

  return {
    activateImported(projectDirectory) {
      try {
        const summary = session.activate(stores.open({ projectDirectory }));
        remember(projectDirectory);
        return summary;
      } catch (error) {
        throw mapStoreError(error);
      }
    },
    close() {
      session.close();
    },
    create(input) {
      const attempt = events?.beginProject('create');
      let projectId: ProjectId | undefined;
      try {
        directories.assertEmptyDirectory(input.directoryPath);
        const timestamp = TimestampSchema.parse(now());
        projectId = nextProjectId();
        const project = ProjectSchema.parse({
          schemaVersion: 1,
          kind: 'project',
          id: projectId,
          name: input.name,
          description: input.description,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        const summary = session.activate(
          stores.create({ projectDirectory: input.directoryPath, project }),
        );
        remember(input.directoryPath);
        attempt?.succeeded(summary.id);
        return summary;
      } catch (error) {
        const failure = mapStoreError(error);
        attempt?.failed(failure.code, projectId);
        throw failure;
      }
    },
    open(directoryPath) {
      const attempt = events?.beginProject('open');
      try {
        const summary = session.activate(stores.open({ projectDirectory: directoryPath }));
        remember(directoryPath);
        attempt?.succeeded(summary.id);
        return summary;
      } catch (error) {
        const failure = mapStoreError(error);
        attempt?.failed(failure.code);
        throw failure;
      }
    },
    openRecent() {
      const attempt = events?.beginProject('recent');
      let directoryPath: string | undefined;
      try {
        directoryPath = recentProjects.load();
        if (directoryPath === undefined) return undefined;
        const summary = session.activate(stores.open({ projectDirectory: directoryPath }));
        attempt?.succeeded(summary.id);
        return summary;
      } catch (error) {
        const failure = mapStoreError(error);
        if (failure.code === 'PROJECT_INVALID' || failure.code === 'INTERNAL_ERROR') {
          try {
            recentProjects.clear();
          } catch {
            // Invalid recent state remains main-only and must not replace the bounded failure.
          }
        }
        attempt?.failed(failure.code);
        throw failure;
      }
    },
  };
}
