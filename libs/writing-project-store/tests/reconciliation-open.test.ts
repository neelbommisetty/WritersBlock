import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  ArtifactIdSchema,
  ArtifactSchema,
  ArtifactVersionIdSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  hashContent,
  ProjectSchema,
  TimestampSchema,
  type Project,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { CreateArtifactCommand } from '../src/contracts.js';
import { openWritingProjectStore } from '../src/index.js';
import {
  createProjectStoreRuntime,
  nodeProjectDatabaseFactory,
  nodeProjectFileScanner,
  nodeProjectStoreDependencies,
  type ProjectDatabaseFactory,
  type ProjectFileScanner,
  type ProjectFileSystem,
} from '../src/testing.js';

const directories: string[] = [];
const createdAt = TimestampSchema.parse('2026-07-12T03:00:00.000Z');
const reconciledAt = TimestampSchema.parse('2026-07-12T04:00:00.000Z');

function project(): Project {
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Open reconciliation',
    description: null,
    createdAt,
    updatedAt: createdAt,
  });
}

function command(value: Project, relativePath: string, content: string): CreateArtifactCommand {
  const artifactId = createArtifactId();
  const versionId = createArtifactVersionId();
  const initialVersion = ArtifactVersionSchema.parse({
    schemaVersion: 1,
    kind: 'artifact-version',
    id: versionId,
    projectId: value.id,
    artifactId,
    ordinal: 1,
    parentVersionId: null,
    content,
    contentHash: hashContent(content),
    origin: { type: 'writer-edit' },
    createdAt: TimestampSchema.parse('2026-07-12T03:01:00.000Z'),
  });
  const artifact = ArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'artifact',
    id: artifactId,
    projectId: value.id,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    title: relativePath,
    relativePath,
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: versionId,
    createdAt: initialVersion.createdAt,
    updatedAt: initialVersion.createdAt,
  });
  return { artifact, initialVersion };
}

function nextCommand(initial: CreateArtifactCommand, content: string) {
  const version = ArtifactVersionSchema.parse({
    ...initial.initialVersion,
    id: createArtifactVersionId(),
    ordinal: 2,
    parentVersionId: initial.initialVersion.id,
    content,
    contentHash: hashContent(content),
    createdAt: reconciledAt,
  });
  const artifact = ArtifactSchema.parse({
    ...initial.artifact,
    currentVersionId: version.id,
    updatedAt: reconciledAt,
  });
  return { artifact, version };
}

function deterministicRuntime(
  overrides: {
    readonly projectFiles?: ProjectFileScanner;
    readonly fileSystem?: ProjectFileSystem;
    readonly databases?: ProjectDatabaseFactory;
  } = {},
) {
  const artifactIds = [
    ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-100000000001'),
    ArtifactIdSchema.parse('artifact_018f2a4b-3c5d-7e6f-8a9b-100000000002'),
  ];
  const versionIds = [
    ArtifactVersionIdSchema.parse('artifactVersion_018f2a4b-3c5d-7e6f-8a9b-200000000001'),
    ArtifactVersionIdSchema.parse('artifactVersion_018f2a4b-3c5d-7e6f-8a9b-200000000002'),
  ];
  return createProjectStoreRuntime({
    ...nodeProjectStoreDependencies,
    ...overrides,
    reconciliation: {
      now: () => reconciledAt,
      createArtifactId: () => {
        const id = artifactIds.shift();
        if (id === undefined) throw new Error('artifact ID fixture exhausted');
        return id;
      },
      createArtifactVersionId: () => {
        const id = versionIds.shift();
        if (id === undefined) throw new Error('version ID fixture exhausted');
        return id;
      },
    },
  });
}

async function setup(relativePath = 'chapter.md', content = 'Before') {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-reconcile-open-'));
  directories.push(directory);
  const value = project();
  const initial = command(value, relativePath, content);
  const runtime = deterministicRuntime();
  const store = runtime.create({ projectDirectory: directory, project: value });
  await store.createArtifact(initial);
  store.close();
  return { directory, value, initial };
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('open-time project file reconciliation', () => {
  it('imports an external edit once without rewriting the Markdown file', async () => {
    const { directory, initial } = await setup();
    const path = join(directory, 'chapter.md');
    writeFileSync(path, 'After');
    const before = { bytes: readFileSync(path), modifiedAt: statSync(path).mtimeMs };
    const store = deterministicRuntime().open({ projectDirectory: directory });
    expect(store.storeRevision).toBe(2);

    expect(store.reconciliation).toEqual({
      status: 'reconciled',
      changes: [
        {
          kind: 'external-edit',
          artifactId: initial.artifact.id,
          relativePath: initial.artifact.relativePath,
          previousVersionId: initial.initialVersion.id,
          versionId: ArtifactVersionIdSchema.parse(
            'artifactVersion_018f2a4b-3c5d-7e6f-8a9b-200000000001',
          ),
        },
      ],
      issues: [],
    });
    const versions = store.artifacts.listVersions(initial.artifact.id);
    expect(versions).toHaveLength(2);
    expect(versions[1]).toEqual(
      expect.objectContaining({ content: 'After', origin: { type: 'writer-edit' } }),
    );
    expect(readFileSync(path)).toEqual(before.bytes);
    expect(statSync(path).mtimeMs).toBe(before.modifiedAt);
    store.close();

    const database = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(
      database
        .prepare(
          "SELECT count(*) AS count FROM artifact_search WHERE artifact_search MATCH 'After'",
        )
        .get()?.count,
    ).toBe(1);
    database.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(reopened.storeRevision).toBe(2);
    expect(reopened.artifacts.listVersions(initial.artifact.id)).toHaveLength(2);
    reopened.close();
  });

  it('preserves identity and history for a unique same-content move', async () => {
    const { directory, initial } = await setup('old/chapter.md', 'Same');
    const targetDirectory = join(directory, 'new');
    nodeProjectStoreDependencies.fileSystem.makeDirectory(targetDirectory);
    renameSync(join(directory, 'old/chapter.md'), join(targetDirectory, 'chapter.md'));

    const store = deterministicRuntime().open({ projectDirectory: directory });
    expect(store.reconciliation).toEqual({
      status: 'reconciled',
      changes: [
        {
          kind: 'path-changed',
          artifactId: initial.artifact.id,
          previousRelativePath: 'old/chapter.md',
          relativePath: 'new/chapter.md',
        },
      ],
      issues: [],
    });
    expect(store.artifacts.get(initial.artifact.id)?.relativePath).toBe('new/chapter.md');
    expect(store.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
    const reconciledArtifact = store.artifacts.get(initial.artifact.id);
    const reconciledState = store.artifactFiles.get(initial.artifact.id);
    store.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(reopened.artifacts.get(initial.artifact.id)).toEqual(reconciledArtifact);
    expect(reopened.artifactFiles.get(initial.artifact.id)).toEqual(reconciledState);
    expect(reopened.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
    reopened.close();
  });

  it('applies a case-only path change and external edit against one baseline', async () => {
    const { directory, initial } = await setup('Chapter.md', 'Before');
    renameSync(join(directory, 'Chapter.md'), join(directory, 'chapter.md'));
    writeFileSync(join(directory, 'chapter.md'), 'After');

    const store = deterministicRuntime().open({ projectDirectory: directory });
    expect(store.reconciliation.status).toBe('reconciled');
    expect(store.reconciliation.changes.map((change) => change.kind)).toEqual([
      'path-changed',
      'external-edit',
    ]);
    expect(store.artifacts.get(initial.artifact.id)?.relativePath).toBe('chapter.md');
    expect(store.artifacts.listVersions(initial.artifact.id)[1]).toEqual(
      expect.objectContaining({ content: 'After', parentVersionId: initial.initialVersion.id }),
    );
    store.close();
  });

  it('records missing files and imports unmatched Markdown as neutral artifacts', async () => {
    const { directory, initial } = await setup('old.md', 'Old');
    rmSync(join(directory, 'old.md'));
    writeFileSync(join(directory, 'new-chapter.md'), 'New');

    const store = deterministicRuntime().open({ projectDirectory: directory });
    expect(store.reconciliation.status).toBe('reconciled');
    expect(store.artifactFiles.get(initial.artifact.id)?.status).toBe('missing');
    const added = store.artifacts.list().find((artifact) => artifact.id !== initial.artifact.id);
    if (added === undefined) throw new Error('Expected imported artifact');
    expect(added).toEqual(
      expect.objectContaining({
        artifactType: BUILTIN_ARTIFACT_TYPES.other,
        title: 'new chapter',
        relativePath: 'new-chapter.md',
      }),
    );
    expect(store.artifactFiles.get(added.id)?.status).toBe('present');
    expect(store.artifacts.listVersions(added.id)[0]).toEqual(
      expect.objectContaining({
        content: 'New',
        origin: {
          type: 'import',
          sourcePath: 'new-chapter.md',
          sourceContentHash: hashContent('New'),
        },
      }),
    );
    expect(readFileSync(join(directory, 'new-chapter.md'), 'utf8')).toBe('New');
    const reconciledGraph = store.readGraph();
    const reconciledStates = store.artifactFiles.list();
    store.close();

    const database = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'), {
      readOnly: true,
    });
    expect(
      database
        .prepare("SELECT count(*) AS count FROM artifact_search WHERE artifact_search MATCH 'New'")
        .get()?.count,
    ).toBe(1);
    database.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(reopened.readGraph()).toEqual(reconciledGraph);
    expect(reopened.artifactFiles.list()).toEqual(reconciledStates);
    reopened.close();
  });

  it('transitions a persisted missing file back to present without a new version', async () => {
    const { directory, initial } = await setup('chapter.md', 'Same');
    rmSync(join(directory, 'chapter.md'));
    const missing = deterministicRuntime().open({ projectDirectory: directory });
    expect(missing.artifactFiles.get(initial.artifact.id)?.status).toBe('missing');
    const missingState = missing.artifactFiles.get(initial.artifact.id);
    missing.close();

    const stillMissing = openWritingProjectStore({ projectDirectory: directory });
    expect(stillMissing.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(stillMissing.artifactFiles.get(initial.artifact.id)).toEqual(missingState);
    stillMissing.close();

    writeFileSync(join(directory, 'chapter.md'), 'Same');
    const present = deterministicRuntime().open({ projectDirectory: directory });
    expect(present.reconciliation.changes).toEqual([
      {
        kind: 'became-present',
        artifactId: initial.artifact.id,
        relativePath: 'chapter.md',
      },
    ]);
    expect(present.artifactFiles.get(initial.artifact.id)).toEqual({
      artifactId: initial.artifact.id,
      status: 'present',
      changedAt: reconciledAt,
    });
    expect(present.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
    const presentState = present.artifactFiles.get(initial.artifact.id);
    present.close();

    const stillPresent = openWritingProjectStore({ projectDirectory: directory });
    expect(stillPresent.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(stillPresent.artifactFiles.get(initial.artifact.id)).toEqual(presentState);
    expect(stillPresent.artifacts.listVersions(initial.artifact.id)).toEqual([
      initial.initialVersion,
    ]);
    stillPresent.close();
  });

  it('uses no project-file mutation capability while reconciling', async () => {
    const { directory, initial } = await setup();
    const path = join(directory, 'chapter.md');
    writeFileSync(path, 'After');
    const base = nodeProjectStoreDependencies.fileSystem;
    const unexpectedMutation = () => {
      throw new Error('reconciliation attempted a project-file mutation');
    };
    const fileSystem: ProjectFileSystem = {
      ...base,
      makeDirectory: unexpectedMutation,
      writeUtf8Exclusive: unexpectedMutation,
      rename: unexpectedMutation,
      remove: unexpectedMutation,
      syncFile: unexpectedMutation,
      syncDirectory: unexpectedMutation,
    };

    const store = deterministicRuntime({ fileSystem }).open({ projectDirectory: directory });
    expect(store.reconciliation.status).toBe('reconciled');
    expect(store.artifacts.listVersions(initial.artifact.id)).toHaveLength(2);
    expect(readFileSync(path, 'utf8')).toBe('After');
    store.close();
  });

  it('returns a readable review state and blocks mutations for ambiguous identity', async () => {
    const { directory, value, initial } = await setup('old.md', 'Same');
    renameSync(join(directory, 'old.md'), join(directory, 'new-a.md'));
    copyFileSync(join(directory, 'new-a.md'), join(directory, 'new-b.md'));

    const store = deterministicRuntime().open({ projectDirectory: directory });
    expect(store.reconciliation.status).toBe('needs-review');
    expect(store.artifacts.get(initial.artifact.id)?.relativePath).toBe('old.md');
    await expect(store.createArtifact(command(value, 'third.md', 'Third'))).rejects.toEqual(
      expect.objectContaining({ code: 'reconciliation-required' }),
    );
    await expect(store.commitArtifactVersion(nextCommand(initial, 'Changed'))).rejects.toEqual(
      expect.objectContaining({ code: 'reconciliation-required' }),
    );
    await expect(store.createBackup()).rejects.toEqual(
      expect.objectContaining({ code: 'reconciliation-required' }),
    );
    expect(store.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
    store.close();
  });

  it('applies no stale plan when two scans observe different content', async () => {
    const { directory, initial } = await setup();
    writeFileSync(join(directory, 'chapter.md'), 'After');
    let calls = 0;
    const projectFiles: ProjectFileScanner = {
      scan(root, limits) {
        calls += 1;
        const result = nodeProjectFileScanner.scan(root, limits);
        if (calls === 1) return result;
        return {
          ...result,
          markdownFiles: result.markdownFiles.map((file) => ({
            ...file,
            content: 'Changed again',
            contentHash: hashContent('Changed again'),
            byteLength: Buffer.byteLength('Changed again'),
          })),
        };
      },
    };
    const store = deterministicRuntime({ projectFiles }).open({ projectDirectory: directory });
    expect(store.reconciliation).toEqual({
      status: 'needs-review',
      changes: [],
      issues: [{ code: 'filesystem-changed', artifactIds: [], relativePaths: [] }],
    });
    expect(store.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
    store.close();
  });

  it('rolls back when a file changes after the transaction begins', async () => {
    const { directory, initial } = await setup();
    const path = join(directory, 'chapter.md');
    writeFileSync(path, 'After');
    let mutateAtBegin = true;
    const databases: ProjectDatabaseFactory = {
      ...nodeProjectDatabaseFactory,
      open(databasePath) {
        const db = nodeProjectDatabaseFactory.open(databasePath);
        const exec = db.exec.bind(db);
        Object.defineProperty(db, 'exec', {
          value(sql: string) {
            exec(sql);
            if (mutateAtBegin && sql === 'BEGIN IMMEDIATE') {
              mutateAtBegin = false;
              writeFileSync(path, 'Changed during transaction');
            }
          },
        });
        return db;
      },
    };

    const store = deterministicRuntime({ databases }).open({ projectDirectory: directory });
    expect(store.reconciliation).toEqual({
      status: 'needs-review',
      changes: [],
      issues: [{ code: 'filesystem-changed', artifactIds: [], relativePaths: [] }],
    });
    expect(store.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
    store.close();
  });

  it.each(['artifact', 'version'] as const)(
    'rejects stale %s metadata changed after graph load',
    async (target) => {
      const { directory, initial } = await setup();
      writeFileSync(join(directory, 'chapter.md'), 'After');
      let mutateAtBegin = true;
      const databases: ProjectDatabaseFactory = {
        ...nodeProjectDatabaseFactory,
        open(databasePath) {
          const db = nodeProjectDatabaseFactory.open(databasePath);
          const exec = db.exec.bind(db);
          Object.defineProperty(db, 'exec', {
            value(sql: string) {
              exec(sql);
              if (!mutateAtBegin || sql !== 'BEGIN IMMEDIATE') return;
              mutateAtBegin = false;
              if (target === 'artifact') {
                const row = db
                  .prepare('SELECT record_json FROM artifacts WHERE id = ?')
                  .get(initial.artifact.id);
                const record = JSON.parse(String(row?.record_json)) as Record<string, unknown>;
                db.prepare('UPDATE artifacts SET record_json = ? WHERE id = ?').run(
                  JSON.stringify({ ...record, title: 'Concurrent title' }),
                  initial.artifact.id,
                );
              } else {
                const row = db
                  .prepare('SELECT record_json FROM artifact_versions WHERE id = ?')
                  .get(initial.initialVersion.id);
                const record = JSON.parse(String(row?.record_json)) as Record<string, unknown>;
                db.prepare(
                  'UPDATE artifact_versions SET ordinal = ?, record_json = ? WHERE id = ?',
                ).run(2, JSON.stringify({ ...record, ordinal: 2 }), initial.initialVersion.id);
              }
            },
          });
          return db;
        },
      };

      const store = deterministicRuntime({ databases }).open({ projectDirectory: directory });
      expect(store.reconciliation.status).toBe('needs-review');
      expect(store.artifacts.get(initial.artifact.id)).toEqual(initial.artifact);
      expect(store.artifacts.listVersions(initial.artifact.id)).toEqual([initial.initialVersion]);
      store.close();
    },
  );

  it('rolls back a multi-action projection after an injected SQL failure', async () => {
    const { directory, initial } = await setup('old.md', 'Old');
    rmSync(join(directory, 'old.md'));
    writeFileSync(join(directory, 'new.md'), 'New');
    const database = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'));
    database.exec(`
      CREATE TRIGGER fail_reconciliation_addition
      BEFORE INSERT ON artifacts
      WHEN NEW.artifact_type_key = 'other'
      BEGIN
        SELECT RAISE(ABORT, 'injected');
      END;
    `);
    database.close();

    const store = deterministicRuntime().open({ projectDirectory: directory });
    expect(store.reconciliation.status).toBe('needs-review');
    expect(store.artifactFiles.get(initial.artifact.id)?.status).toBe('present');
    expect(store.artifacts.list()).toEqual([initial.artifact]);
    store.close();
  });

  it('fails closed on an ambiguous SQLite commit and is clean after reopen', async () => {
    const { directory, initial } = await setup();
    writeFileSync(join(directory, 'chapter.md'), 'After');
    let failCommit = true;
    const databases: ProjectDatabaseFactory = {
      ...nodeProjectDatabaseFactory,
      open(path) {
        const db = nodeProjectDatabaseFactory.open(path);
        const exec = db.exec.bind(db);
        Object.defineProperty(db, 'exec', {
          value(sql: string) {
            exec(sql);
            if (failCommit && sql === 'COMMIT') {
              failCommit = false;
              throw new Error('ambiguous commit');
            }
          },
        });
        return db;
      },
    };

    expect(() => deterministicRuntime({ databases }).open({ projectDirectory: directory })).toThrow(
      expect.objectContaining({ code: 'store-recovery-required' }),
    );
    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(reopened.artifacts.listVersions(initial.artifact.id)).toHaveLength(2);
    expect(reopened.storeRevision).toBe(2);
    reopened.close();
  });
});
