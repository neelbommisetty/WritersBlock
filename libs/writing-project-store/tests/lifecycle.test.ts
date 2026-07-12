import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSchema,
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  ProjectSchema,
  projectRelativeMarkdownPathKey,
  TimestampSchema,
  type Project,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createWritingProjectStore,
  openWritingProjectStore,
  ProjectStoreError,
} from '../src/index.js';
import {
  createProjectStoreRuntime,
  nodeProjectDatabaseFactory,
  nodeProjectStoreDependencies,
  type ProjectDatabaseFactory,
  type ProjectFileSystem,
} from '../src/testing.js';
import { BUNDLED_MIGRATIONS } from '../src/migrations/generated.js';

const directories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-lifecycle-'));
  directories.push(directory);
  return directory;
}

function project(): Project {
  const timestamp = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Lifecycle novel',
    description: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    futureField: 'preserved',
  });
}

function expectStoreCode(operation: () => unknown, code: ProjectStoreError['code']): void {
  expect(operation).toThrowError(expect.objectContaining({ code, message: code }));
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('Writing Project store lifecycle', () => {
  it('creates, closes, and reopens a complete portable project', () => {
    const directory = temporaryDirectory();
    const expectedProject = project();
    const created = createWritingProjectStore({
      projectDirectory: directory,
      project: expectedProject,
    });

    expect(created.readGraph()).toEqual({
      project: expectedProject,
      artifacts: [],
      artifactVersions: [],
      artifactRelations: [],
      conversations: [],
      messages: [],
      agentRuns: [],
      toolActivities: [],
      revisionProposals: [],
      decisions: [],
      projectMemories: [],
      evaluations: [],
    });
    expect(JSON.parse(readFileSync(join(directory, 'writersblock.json'), 'utf8'))).toEqual(
      created.manifest,
    );

    created.close();
    created.close();
    expectStoreCode(() => created.projects.get(), 'store-closed');

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.storeRevision).toBe(0);
    expect(reopened.projects.get()).toEqual(expectedProject);
    expect(reopened.artifacts.list()).toEqual([]);
    expect(reopened.artifactFiles.list()).toEqual([]);
    reopened.close();
    expectStoreCode(() => reopened.storeRevision, 'store-closed');
    expectStoreCode(() => reopened.artifactFiles.list(), 'store-closed');
  });

  it('upgrades a verified schema-v1 database and manifest before normal startup', () => {
    const directory = temporaryDirectory();
    const expectedProject = project();
    const hidden = join(directory, '.writersblock');
    mkdirSync(join(hidden, 'staging'), { recursive: true });
    mkdirSync(join(hidden, 'backups'), { recursive: true });
    writeFileSync(
      join(directory, 'writersblock.json'),
      `${JSON.stringify({
        format: 'writersblock-project',
        manifestVersion: 1,
        project: expectedProject,
        store: {
          kind: 'sqlite',
          relativePath: '.writersblock/project.sqlite3',
          schemaVersion: 1,
        },
      })}\n`,
    );
    const database = new DatabaseSync(join(hidden, 'project.sqlite3'));
    const initial = BUNDLED_MIGRATIONS[0];
    database.exec(initial.sql);
    database
      .prepare(
        `INSERT INTO store_migrations
        (sequence, id, checksum, store_schema_version, applied_at)
       VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        initial.sequence,
        initial.id,
        initial.checksum,
        initial.storeSchemaVersion,
        expectedProject.createdAt,
      );
    database.exec('PRAGMA user_version = 1');
    database
      .prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        1,
        expectedProject.id,
        expectedProject.schemaVersion,
        JSON.stringify(expectedProject),
        expectedProject.createdAt,
        expectedProject.updatedAt,
      );
    database
      .prepare('INSERT INTO store_metadata VALUES (?, ?, ?, ?, ?)')
      .run(1, 'writersblock-project-store', 1, expectedProject.id, expectedProject.createdAt);
    database.close();

    const upgraded = openWritingProjectStore({ projectDirectory: directory });
    expect(upgraded.storeRevision).toBe(0);
    expect(upgraded.manifest.store.schemaVersion).toBe(2);
    expect(JSON.parse(readFileSync(join(directory, 'writersblock.json'), 'utf8'))).toEqual(
      upgraded.manifest,
    );
    upgraded.close();

    const verified = new DatabaseSync(join(hidden, 'project.sqlite3'), { readOnly: true });
    expect(verified.prepare('PRAGMA user_version').get()?.user_version).toBe(2);
    expect(
      verified.prepare('SELECT schema_version, store_revision FROM store_metadata').get(),
    ).toEqual({
      schema_version: 2,
      store_revision: 0,
    });
    verified.close();
  });

  it('rejects relative roots, missing projects, and reserved-file overwrite', () => {
    expectStoreCode(
      () => createWritingProjectStore({ projectDirectory: 'relative', project: project() }),
      'project-path-invalid',
    );

    const missing = join(temporaryDirectory(), 'missing');
    expectStoreCode(
      () => openWritingProjectStore({ projectDirectory: missing }),
      'project-not-found',
    );

    const directory = temporaryDirectory();
    const value = project();
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    store.close();
    const manifestBefore = readFileSync(join(directory, 'writersblock.json'), 'utf8');
    expectStoreCode(
      () => createWritingProjectStore({ projectDirectory: directory, project: value }),
      'project-already-exists',
    );
    expect(readFileSync(join(directory, 'writersblock.json'), 'utf8')).toBe(manifestBefore);
  });

  it('fails closed when database identity drifts from the manifest', () => {
    const directory = temporaryDirectory();
    const store = createWritingProjectStore({ projectDirectory: directory, project: project() });
    store.close();

    const db = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'));
    db.exec('PRAGMA foreign_keys = OFF');
    db.prepare('UPDATE store_metadata SET project_id = ? WHERE slot = 1').run(createProjectId());
    db.close();

    expectStoreCode(
      () => openWritingProjectStore({ projectDirectory: directory }),
      'store-corrupt',
    );
  });

  it('rejects a symlinked primary database without touching its external target', () => {
    const directory = temporaryDirectory();
    const store = createWritingProjectStore({ projectDirectory: directory, project: project() });
    store.close();
    const primary = join(directory, '.writersblock/project.sqlite3');
    const external = join(temporaryDirectory(), 'external.sqlite3');
    copyFileSync(primary, external);
    const before = readFileSync(external);
    unlinkSync(primary);
    symlinkSync(external, primary);

    expectStoreCode(
      () => openWritingProjectStore({ projectDirectory: directory }),
      'store-invalid',
    );
    expect(readFileSync(external)).toEqual(before);
  });

  it('rejects foreign-project rows while opening instead of filtering them out', () => {
    const directory = temporaryDirectory();
    const value = project();
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    store.close();

    const timestamp = TimestampSchema.parse('2026-07-11T12:00:00.000Z');
    const artifact = ArtifactSchema.parse({
      schemaVersion: 1,
      kind: 'artifact',
      id: createArtifactId(),
      projectId: createProjectId(),
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      title: 'Foreign chapter',
      relativePath: 'foreign/chapter.md',
      canonicalStatus: 'canonical',
      lifecycleStatus: 'active',
      currentVersionId: createArtifactVersionId(),
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const db = new DatabaseSync(join(directory, '.writersblock/project.sqlite3'));
    db.exec('PRAGMA foreign_keys = OFF');
    db.prepare('INSERT INTO artifacts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      artifact.id,
      artifact.projectId,
      artifact.schemaVersion,
      artifact.artifactType.key,
      artifact.relativePath,
      projectRelativeMarkdownPathKey(artifact.relativePath),
      artifact.currentVersionId,
      artifact.canonicalStatus,
      artifact.lifecycleStatus,
      JSON.stringify(artifact),
      artifact.createdAt,
      artifact.updatedAt,
    );
    db.close();

    expectStoreCode(
      () => openWritingProjectStore({ projectDirectory: directory }),
      'store-corrupt',
    );
  });

  it('classifies startup failures before opening the database for writes', () => {
    const directory = temporaryDirectory();
    const store = createWritingProjectStore({ projectDirectory: directory, project: project() });
    store.close();

    const lockedDatabases: ProjectDatabaseFactory = {
      ...nodeProjectDatabaseFactory,
      open() {
        throw new Error('writable open must not run');
      },
      openReadOnly() {
        throw Object.assign(new Error('injected'), { errcode: 5 });
      },
    };
    const lockedRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      databases: lockedDatabases,
    });
    expectStoreCode(() => lockedRuntime.open({ projectDirectory: directory }), 'store-locked');

    const writableLockedRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      databases: {
        ...nodeProjectDatabaseFactory,
        open() {
          throw Object.assign(new Error('injected'), { errcode: 5 });
        },
      },
    });
    expectStoreCode(
      () => writableLockedRuntime.open({ projectDirectory: directory }),
      'store-locked',
    );

    const unavailableDatabases: ProjectDatabaseFactory = {
      ...lockedDatabases,
      openReadOnly() {
        throw new Error('injected');
      },
    };
    const unavailableRuntime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      databases: unavailableDatabases,
    });
    expectStoreCode(
      () => unavailableRuntime.open({ projectDirectory: directory }),
      'store-io-failed',
    );
  });

  it('distinguishes recognized corruption from a newer store version', () => {
    const corruptDirectory = temporaryDirectory();
    const corruptStore = createWritingProjectStore({
      projectDirectory: corruptDirectory,
      project: project(),
    });
    corruptStore.close();
    const corruptPrimary = join(corruptDirectory, '.writersblock/project.sqlite3');
    const corruptMarkdown = join(corruptDirectory, 'draft.md');
    writeFileSync(corruptPrimary, 'not a database');
    writeFileSync(corruptMarkdown, 'canonical evidence');
    const corruptBefore = readFileSync(corruptPrimary);
    expectStoreCode(
      () => openWritingProjectStore({ projectDirectory: corruptDirectory }),
      'store-corrupt',
    );
    expect(readFileSync(corruptPrimary)).toEqual(corruptBefore);
    expect(readFileSync(corruptMarkdown, 'utf8')).toBe('canonical evidence');

    const newerDirectory = temporaryDirectory();
    const newerStore = createWritingProjectStore({
      projectDirectory: newerDirectory,
      project: project(),
    });
    newerStore.close();
    const newerDatabase = new DatabaseSync(join(newerDirectory, '.writersblock/project.sqlite3'));
    newerDatabase.exec('PRAGMA user_version = 3');
    newerDatabase.close();
    const newerPrimary = join(newerDirectory, '.writersblock/project.sqlite3');
    const newerBefore = readFileSync(newerPrimary);
    expectStoreCode(
      () => openWritingProjectStore({ projectDirectory: newerDirectory }),
      'store-version-newer',
    );
    expect(readFileSync(newerPrimary)).toEqual(newerBefore);
  });

  it('uses the injected filesystem boundary', () => {
    const calls: string[] = [];
    const base = nodeProjectStoreDependencies.fileSystem;
    const fileSystem: ProjectFileSystem = {
      ...base,
      makeDirectory(path) {
        calls.push('make-directory');
        base.makeDirectory(path);
      },
      rename(source, target) {
        calls.push('rename');
        base.rename(source, target);
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, fileSystem });
    const store = runtime.create({ projectDirectory: temporaryDirectory(), project: project() });
    expect(calls).toContain('make-directory');
    expect(calls).toContain('rename');
    store.close();
  });

  it('keeps the manifest hidden and cleans owned files when creation fails', () => {
    const directory = temporaryDirectory();
    const base = nodeProjectStoreDependencies.fileSystem;
    const failingFileSystem: ProjectFileSystem = {
      ...base,
      syncFile() {
        throw new Error('injected');
      },
    };
    const runtime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      fileSystem: failingFileSystem,
    });
    expectStoreCode(
      () => runtime.create({ projectDirectory: directory, project: project() }),
      'store-io-failed',
    );
    expect(existsSync(join(directory, 'writersblock.json'))).toBe(false);
    expect(existsSync(join(directory, '.writersblock/project.sqlite3'))).toBe(false);

    const retried = createWritingProjectStore({ projectDirectory: directory, project: project() });
    retried.close();
  });

  it('maps driver close failures to a bounded error and settles closed state', () => {
    const databases: ProjectDatabaseFactory = {
      ...nodeProjectDatabaseFactory,
      open(path) {
        const db = nodeProjectDatabaseFactory.open(path);
        const close = db.close.bind(db);
        Object.defineProperty(db, 'close', {
          value() {
            close();
            throw new Error('injected');
          },
        });
        return db;
      },
    };
    const runtime = createProjectStoreRuntime({ ...nodeProjectStoreDependencies, databases });
    const store = runtime.create({ projectDirectory: temporaryDirectory(), project: project() });
    expectStoreCode(() => store.close(), 'store-io-failed');
    expect(() => store.close()).not.toThrow();
    expectStoreCode(() => store.readGraph(), 'store-closed');
  });
});
