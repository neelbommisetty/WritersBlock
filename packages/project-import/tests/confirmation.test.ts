import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ArtifactIdSchema,
  ArtifactVersionIdSchema,
  ProjectIdSchema,
} from '@writers-block/writing-project-domain';
import {
  createWritingProjectStore,
  openWritingProjectStore,
  type WritingProjectStore,
} from '@writers-block/writing-project-store';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createProjectImportConfirmationRuntime,
  nodeProjectImportPublishFileSystem,
  scanProjectImport,
  type PrepareProjectImportInput,
  type ProjectImportConfirmationDependencies,
  type ProjectImportCorrection,
  type ProjectImportPublishFileSystem,
} from '../src/index.js';

const directories: string[] = [];
const CREATED_AT = '2026-07-12T06:30:00.000Z';
const ATTEMPT_ID = '018f2a4b-3c5d-7e6f-8a9b-500000000001';
const PROJECT_ID = ProjectIdSchema.parse('project_018f2a4b-3c5d-7e6f-8a9b-500000000002');
const ARTIFACT_IDS = [
  ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-500000000003'),
  ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-500000000004'),
  ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-500000000005'),
];
const VERSION_IDS = [
  ArtifactVersionIdSchema.parse('artifactVersion_018f2a4b-3c5d-7e6f-8a9b-500000000006'),
  ArtifactVersionIdSchema.parse('artifactVersion_018f2a4b-3c5d-7e6f-8a9b-500000000007'),
  ArtifactVersionIdSchema.parse('artifactVersion_018f2a4b-3c5d-7e6f-8a9b-500000000008'),
];

function temporaryDirectory(label: string): string {
  const directory = mkdtempSync(join(tmpdir(), `writersblock-import-${label}-`));
  directories.push(directory);
  return directory;
}

function fixture() {
  const root = temporaryDirectory('fixture');
  const source = join(root, 'source');
  mkdirSync(source);
  writeFileSync(join(source, 'chapter.txt'), 'The train left before dawn.');
  writeFileSync(join(source, 'characters.md'), '# Characters\n\nMara — conductor.');
  writeFileSync(join(source, 'outline.md'), '# Outline\n\n1. Departure');
  return { root, source, destination: join(root, 'Imported Novel') };
}

function sourceSnapshot(source: string): unknown {
  return readdirSync(source, { recursive: true })
    .map(String)
    .map((relativePath) => {
      const path = join(source, relativePath);
      const status = lstatSync(path);
      return {
        relativePath,
        kind: status.isDirectory() ? 'directory' : 'file',
        bytes: status.isFile() ? readFileSync(path).toString('hex') : undefined,
      };
    });
}

function corrections(source: string): ProjectImportCorrection[] {
  return scanProjectImport(source).candidates.map((candidate) => {
    switch (candidate.relativePath) {
      case 'chapter.txt':
        return {
          artifactType: 'manuscript',
          included: true,
          order: 0,
          sourceRelativePath: candidate.relativePath,
          targetRelativePath: 'manuscript/01-opening.md',
          title: 'Opening',
        };
      case 'outline.md':
        return {
          artifactType: 'outline',
          included: true,
          order: 1,
          sourceRelativePath: candidate.relativePath,
          targetRelativePath: 'planning/outline.md',
          title: 'Working outline',
        };
      default:
        return {
          artifactType: 'character-notes',
          included: false,
          order: 2,
          sourceRelativePath: candidate.relativePath,
          targetRelativePath: 'notes/characters.md',
          title: 'Characters',
        };
    }
  });
}

function input(source: string, destinationDirectory: string): PrepareProjectImportInput {
  return {
    corrections: corrections(source),
    destinationDirectory,
    preview: scanProjectImport(source),
    projectDescription: 'A fixture import.',
    projectName: 'Northbound',
    sourceDirectory: source,
  };
}

function runtime(
  overrides: Partial<
    Pick<ProjectImportConfirmationDependencies, 'fileSystem' | 'scan' | 'stores'>
  > = {},
) {
  const artifactIds = [...ARTIFACT_IDS];
  const versionIds = [...VERSION_IDS];
  return createProjectImportConfirmationRuntime({
    createArtifactId: () => artifactIds.shift()!,
    createArtifactVersionId: () => versionIds.shift()!,
    createAttemptId: () => ATTEMPT_ID,
    createProjectId: () => PROJECT_ID,
    now: () => CREATED_AT,
    scan: scanProjectImport,
    ...overrides,
  });
}

function boundStoreValue(target: WritingProjectStore, property: string | symbol): unknown {
  const value = Reflect.get(target, property, target) as unknown;
  return typeof value === 'function'
    ? (value as (...arguments_: never[]) => unknown).bind(target)
    : value;
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('project import confirmation', () => {
  it('publishes a corrected project with stable IDs, order, provenance, and source bytes', async () => {
    const { source, destination } = fixture();
    const before = sourceSnapshot(source);
    const firstRuntime = runtime();
    const plan = firstRuntime.prepare(input(source, destination));
    const repeated = runtime().prepare(input(source, `${destination} copy`));

    expect(repeated.project.id).toBe(plan.project.id);
    expect(repeated.items.map(({ artifactId }) => artifactId)).toEqual(
      plan.items.map(({ artifactId }) => artifactId),
    );
    await firstRuntime.execute(plan);

    expect(sourceSnapshot(source)).toEqual(before);
    expect(readFileSync(join(destination, 'manuscript/01-opening.md'), 'utf8')).toBe(
      'The train left before dawn.',
    );
    const store = openWritingProjectStore({ projectDirectory: destination });
    expect(store.projects.get().id).toBe(PROJECT_ID);
    expect(
      store.artifacts.list().map(({ id, title, relativePath, artifactType }) => ({
        id,
        title,
        relativePath,
        type: artifactType.key,
      })),
    ).toEqual([
      {
        id: ARTIFACT_IDS[0],
        title: 'Opening',
        relativePath: 'manuscript/01-opening.md',
        type: 'manuscript',
      },
      {
        id: ARTIFACT_IDS[1],
        title: 'Working outline',
        relativePath: 'planning/outline.md',
        type: 'outline',
      },
    ]);
    const openingVersion = store.artifacts.listVersions(ARTIFACT_IDS[0])[0];
    expect(openingVersion).toEqual(
      expect.objectContaining({
        content: 'The train left before dawn.',
        origin: {
          type: 'import',
          sourcePath: 'chapter.txt',
          sourceContentHash: openingVersion?.contentHash,
        },
      }),
    );
    store.close();
  });

  it('rejects invalid corrections and changed source before staging', async () => {
    const { root, source, destination } = fixture();
    const value = input(source, destination);
    const invalid = {
      ...value,
      corrections: value.corrections.map((correction) =>
        correction.included ? { ...correction, targetRelativePath: 'duplicate.md' } : correction,
      ),
    };
    expect(() => runtime().prepare(invalid)).toThrowError(
      expect.objectContaining({ code: 'import-plan-invalid' }),
    );

    const planRuntime = runtime();
    const foreignPlan = planRuntime.prepare(input(source, destination));
    await expect(planRuntime.execute({ ...foreignPlan })).rejects.toEqual(
      expect.objectContaining({ code: 'import-plan-invalid' }),
    );

    const changedSourceRuntime = runtime();
    const validPlan = changedSourceRuntime.prepare(input(source, destination));
    writeFileSync(join(source, 'chapter.txt'), 'Changed after preview.');
    await expect(changedSourceRuntime.execute(validPlan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-source-changed' }),
    );
    expect(readdirSync(root).sort()).toEqual(['source']);
  });

  it('cancels between writes and removes only its unpublished staging directory', async () => {
    const { root, source, destination } = fixture();
    const before = sourceSnapshot(source);
    const controller = new AbortController();
    const stores = {
      create(createInput: Parameters<typeof createWritingProjectStore>[0]): WritingProjectStore {
        const store = createWritingProjectStore(createInput);
        let writes = 0;
        return new Proxy(store, {
          get(target, property) {
            if (property === 'createArtifact') {
              return async (...args: Parameters<WritingProjectStore['createArtifact']>) => {
                await target.createArtifact(...args);
                writes += 1;
                if (writes === 1) controller.abort();
              };
            }
            return boundStoreValue(target, property);
          },
        });
      },
    };
    const value = runtime({ stores });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan, { signal: controller.signal })).rejects.toEqual(
      expect.objectContaining({ code: 'import-cancelled' }),
    );
    expect(sourceSnapshot(source)).toEqual(before);
    expect(readdirSync(root).sort()).toEqual(['source']);
  });

  it('revalidates source immediately before publish', async () => {
    const { root, source, destination } = fixture();
    const stores = {
      create(createInput: Parameters<typeof createWritingProjectStore>[0]): WritingProjectStore {
        const store = createWritingProjectStore(createInput);
        let changed = false;
        return new Proxy(store, {
          get(target, property) {
            if (property === 'createArtifact') {
              return async (...args: Parameters<WritingProjectStore['createArtifact']>) => {
                await target.createArtifact(...args);
                if (!changed) {
                  changed = true;
                  writeFileSync(join(source, 'chapter.txt'), 'Externally changed during import.');
                }
              };
            }
            return boundStoreValue(target, property);
          },
        });
      },
    };
    const value = runtime({ stores });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-source-changed' }),
    );
    expect(readdirSync(root).sort()).toEqual(['source']);
  });

  it('treats publication as the cancellation linearization point', async () => {
    const { source, destination } = fixture();
    const controller = new AbortController();
    const publishingFileSystem = {
      ...nodeProjectImportPublishFileSystem,
      publish(staging) {
        controller.abort();
        nodeProjectImportPublishFileSystem.publish(staging);
        throw new Error('injected post-rename failure');
      },
    } satisfies ProjectImportPublishFileSystem;
    const value = runtime({ fileSystem: publishingFileSystem });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan, { signal: controller.signal })).resolves.toEqual(
      expect.objectContaining({ projectId: PROJECT_ID }),
    );
    const store = openWritingProjectStore({ projectDirectory: destination });
    expect(store.artifacts.list()).toHaveLength(2);
    store.close();
  });

  it('allows only one concurrent execution of a prepared plan to publish', async () => {
    const { source, destination } = fixture();
    const value = runtime();
    const plan = value.prepare(input(source, destination));

    const results = await Promise.allSettled([value.execute(plan), value.execute(plan)]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(({ status }) => status === 'rejected')).toHaveLength(1);
    const store = openWritingProjectStore({ projectDirectory: destination });
    expect(store.artifacts.list()).toHaveLength(2);
    store.close();
  });

  it('reports a published project distinctly when verification cannot run', async () => {
    const { source, destination } = fixture();
    const value = runtime({
      stores: {
        open() {
          throw new Error('injected verification failure');
        },
      },
    });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-published-unverified' }),
    );
    const store = openWritingProjectStore({ projectDirectory: destination });
    expect(store.projects.get().id).toBe(PROJECT_ID);
    store.close();
  });

  it('rejects a published project whose contents no longer match the prepared plan', async () => {
    const { source, destination } = fixture();
    const value = runtime({
      stores: {
        open(openInput) {
          writeFileSync(
            join(openInput.projectDirectory, 'manuscript/01-opening.md'),
            'Changed after publication.',
          );
          return openWritingProjectStore(openInput);
        },
      },
    });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-published-unverified' }),
    );
    const store = openWritingProjectStore({ projectDirectory: destination });
    expect(store.projects.get().id).toBe(PROJECT_ID);
    expect(readFileSync(join(destination, 'manuscript/01-opening.md'), 'utf8')).toBe(
      'Changed after publication.',
    );
    store.close();
  });

  it('fails closed when the destination exists or appears at publish', async () => {
    const first = fixture();
    mkdirSync(first.destination);
    writeFileSync(join(first.destination, 'competitor.txt'), 'untouched');
    const firstRuntime = runtime();
    const firstPlan = firstRuntime.prepare(input(first.source, first.destination));
    await expect(firstRuntime.execute(firstPlan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-destination-exists' }),
    );
    expect(readFileSync(join(first.destination, 'competitor.txt'), 'utf8')).toBe('untouched');

    const second = fixture();
    const racingFileSystem = {
      ...nodeProjectImportPublishFileSystem,
      publish(staging) {
        mkdirSync(staging.destinationDirectory);
        writeFileSync(join(staging.destinationDirectory, 'competitor.txt'), 'untouched');
        nodeProjectImportPublishFileSystem.publish(staging);
      },
    } satisfies ProjectImportPublishFileSystem;
    const secondRuntime = runtime({ fileSystem: racingFileSystem });
    const secondPlan = secondRuntime.prepare(input(second.source, second.destination));
    await expect(secondRuntime.execute(secondPlan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-destination-exists' }),
    );
    expect(readFileSync(join(second.destination, 'competitor.txt'), 'utf8')).toBe('untouched');
    expect(readdirSync(second.root).sort()).toEqual(['Imported Novel', 'source']);
  });

  it('rejects a destination that resolves inside the source through a symlink ancestor', async () => {
    const { root, source } = fixture();
    mkdirSync(join(source, 'nested'));
    symlinkSync(source, join(root, 'source-link'));
    const destination = join(root, 'source-link', 'nested', 'Imported Novel');
    const value = runtime();
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-plan-invalid' }),
    );
    expect(readdirSync(join(source, 'nested'))).toEqual([]);
  });

  it('maps injected store failure without publishing or mutating sources', async () => {
    const { root, source, destination } = fixture();
    const before = sourceSnapshot(source);
    const stores = {
      create(createInput: Parameters<typeof createWritingProjectStore>[0]): WritingProjectStore {
        const store = createWritingProjectStore(createInput);
        return new Proxy(store, {
          get(target, property) {
            if (property === 'createArtifact') {
              return () => Promise.reject(new Error('injected private failure'));
            }
            return boundStoreValue(target, property);
          },
        });
      },
    };
    const value = runtime({ stores });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-io-failed', message: 'import-io-failed' }),
    );
    expect(sourceSnapshot(source)).toEqual(before);
    expect(readdirSync(root).sort()).toEqual(['source']);
  });

  it('preserves staging when unexpected evidence appears inside it', async () => {
    const { root, source, destination } = fixture();
    const stores = {
      create(createInput: Parameters<typeof createWritingProjectStore>[0]): WritingProjectStore {
        const store = createWritingProjectStore(createInput);
        return new Proxy(store, {
          get(target, property) {
            if (property === 'createArtifact') {
              writeFileSync(join(createInput.projectDirectory, 'unexpected.txt'), 'evidence');
              return () => Promise.reject(new Error('injected private failure'));
            }
            return boundStoreValue(target, property);
          },
        });
      },
    };
    const value = runtime({ stores });
    const plan = value.prepare(input(source, destination));

    await expect(value.execute(plan)).rejects.toEqual(
      expect.objectContaining({ code: 'import-staging-conflict' }),
    );
    expect(readdirSync(root).sort()).toEqual([`.writersblock-import-${ATTEMPT_ID}`, 'source']);
    expect(
      readFileSync(join(root, `.writersblock-import-${ATTEMPT_ID}`, 'unexpected.txt'), 'utf8'),
    ).toBe('evidence');
  });
});
