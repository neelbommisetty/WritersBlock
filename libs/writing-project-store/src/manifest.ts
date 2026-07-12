import {
  CURRENT_SCHEMA_VERSION,
  ProjectSchema,
  type Project,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

export const PROJECT_MANIFEST_FILENAME = 'writersblock.json' as const;
export const PROJECT_FORMAT = 'writersblock-project' as const;
export const CURRENT_MANIFEST_VERSION = 1 as const;
export const PROJECT_STORE_RELATIVE_PATH = '.writersblock/project.sqlite3' as const;
export const CURRENT_DATABASE_VERSION = 7 as const;
const SUPPORTED_DATABASE_VERSIONS = [1, 2, 3, 4, 5, 6, CURRENT_DATABASE_VERSION] as const;

export const ProjectManifestSchema = z
  .object({
    format: z.literal(PROJECT_FORMAT),
    manifestVersion: z.literal(CURRENT_MANIFEST_VERSION),
    project: ProjectSchema,
    store: z
      .object({
        kind: z.literal('sqlite'),
        relativePath: z.literal(PROJECT_STORE_RELATIVE_PATH),
        schemaVersion: z.union([
          z.literal(1),
          z.literal(2),
          z.literal(3),
          z.literal(4),
          z.literal(5),
          z.literal(6),
          z.literal(CURRENT_DATABASE_VERSION),
        ]),
      })
      .strict(),
  })
  .strict();

export type ProjectManifest = z.infer<typeof ProjectManifestSchema>;

export type ProjectManifestErrorCode =
  | 'manifest-invalid'
  | 'manifest-store-version-newer'
  | 'manifest-store-version-unsupported'
  | 'manifest-project-version-newer'
  | 'manifest-project-version-unsupported'
  | 'manifest-version-newer'
  | 'manifest-version-unsupported';

export interface ProjectManifestIssue {
  readonly code: string;
  readonly path: string;
}

export class ProjectManifestError extends Error {
  constructor(
    readonly code: ProjectManifestErrorCode,
    readonly issues: readonly ProjectManifestIssue[],
  ) {
    super(code);
    this.name = 'ProjectManifestError';
  }
}

function issuePath(path: PropertyKey[]): string {
  return path.map(String).join('.');
}

function readManifestVersion(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('manifestVersion' in input)) {
    return undefined;
  }
  return (input as { manifestVersion?: unknown }).manifestVersion;
}

function readStoreVersion(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('store' in input)) return undefined;
  const store = (input as { store?: unknown }).store;
  if (typeof store !== 'object' || store === null || !('schemaVersion' in store)) return undefined;
  return (store as { schemaVersion?: unknown }).schemaVersion;
}

function readProjectVersion(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('project' in input)) return undefined;
  const project = (input as { project?: unknown }).project;
  if (typeof project !== 'object' || project === null || !('schemaVersion' in project)) {
    return undefined;
  }
  return (project as { schemaVersion?: unknown }).schemaVersion;
}

export function parseProjectManifest(input: unknown): ProjectManifest {
  const manifestVersion = readManifestVersion(input);
  if (typeof manifestVersion === 'number' && manifestVersion > CURRENT_MANIFEST_VERSION) {
    throw new ProjectManifestError('manifest-version-newer', [
      { code: 'unsupported_value', path: 'manifestVersion' },
    ]);
  }
  if (manifestVersion !== undefined && manifestVersion !== CURRENT_MANIFEST_VERSION) {
    throw new ProjectManifestError('manifest-version-unsupported', [
      { code: 'unsupported_value', path: 'manifestVersion' },
    ]);
  }

  const storeVersion = readStoreVersion(input);
  if (typeof storeVersion === 'number' && storeVersion > CURRENT_DATABASE_VERSION) {
    throw new ProjectManifestError('manifest-store-version-newer', [
      { code: 'unsupported_value', path: 'store.schemaVersion' },
    ]);
  }
  if (
    storeVersion !== undefined &&
    !SUPPORTED_DATABASE_VERSIONS.includes(
      storeVersion as (typeof SUPPORTED_DATABASE_VERSIONS)[number],
    )
  ) {
    throw new ProjectManifestError('manifest-store-version-unsupported', [
      { code: 'unsupported_value', path: 'store.schemaVersion' },
    ]);
  }

  const projectVersion = readProjectVersion(input);
  if (typeof projectVersion === 'number' && projectVersion > CURRENT_SCHEMA_VERSION) {
    throw new ProjectManifestError('manifest-project-version-newer', [
      { code: 'unsupported_value', path: 'project.schemaVersion' },
    ]);
  }
  if (projectVersion !== undefined && projectVersion !== CURRENT_SCHEMA_VERSION) {
    throw new ProjectManifestError('manifest-project-version-unsupported', [
      { code: 'unsupported_value', path: 'project.schemaVersion' },
    ]);
  }

  const parsed = ProjectManifestSchema.safeParse(input);
  if (!parsed.success) {
    throw new ProjectManifestError(
      'manifest-invalid',
      parsed.error.issues.map((issue) => ({ code: issue.code, path: issuePath(issue.path) })),
    );
  }
  return parsed.data;
}

export function parseProjectManifestJson(json: string): ProjectManifest {
  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch {
    throw new ProjectManifestError('manifest-invalid', [{ code: 'invalid_json', path: '$' }]);
  }
  return parseProjectManifest(input);
}

export function createProjectManifest(project: Project): ProjectManifest {
  return ProjectManifestSchema.parse({
    format: PROJECT_FORMAT,
    manifestVersion: CURRENT_MANIFEST_VERSION,
    project,
    store: {
      kind: 'sqlite',
      relativePath: PROJECT_STORE_RELATIVE_PATH,
      schemaVersion: CURRENT_DATABASE_VERSION,
    },
  });
}
