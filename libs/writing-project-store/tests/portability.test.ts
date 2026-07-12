import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  ArtifactSchema,
  ArtifactVersionSchema,
  hashContent,
  ProjectSchema,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import fixture from './fixtures/portable-project.json';
import {
  createWritingProjectStore,
  openWritingProjectStore,
  type CreateArtifactCommand,
} from '../src/index.js';

const temporaryDirectories: string[] = [];

function temporaryDirectory(label: string): string {
  const directory = mkdtempSync(join(tmpdir(), `writersblock-${label}-`));
  temporaryDirectories.push(directory);
  return directory;
}

function fixtureRecords(): CreateArtifactCommand {
  const project = ProjectSchema.parse(fixture.project);
  const version = ArtifactVersionSchema.parse({
    ...fixture.version,
    projectId: project.id,
    artifactId: fixture.artifact.id,
    contentHash: hashContent(fixture.version.content),
  });
  const artifact = ArtifactSchema.parse({
    ...fixture.artifact,
    projectId: project.id,
    currentVersionId: version.id,
  });
  return { artifact, initialVersion: version };
}

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop()!, { force: true, recursive: true });
  }
});

describe('portable project fixture', () => {
  it('survives a closed whole-folder copy and reconciles common external changes', async () => {
    const source = temporaryDirectory('portable-source');
    const destinationParent = temporaryDirectory('portable-destination');
    const destination = join(destinationParent, 'copied-project');
    const command = fixtureRecords();
    const project = ProjectSchema.parse(fixture.project);

    const created = createWritingProjectStore({ projectDirectory: source, project });
    await created.createArtifact(command);
    created.close();

    cpSync(source, destination, { recursive: true });

    const copied = openWritingProjectStore({ projectDirectory: destination });
    expect(copied.startup).toEqual({ status: 'normal' });
    expect(copied.projects.get()).toEqual(project);
    expect(copied.artifacts.get(command.artifact.id)).toEqual(command.artifact);
    expect(copied.artifacts.listVersions(command.artifact.id)).toEqual([command.initialVersion]);
    copied.close();

    const originalPath = join(destination, command.artifact.relativePath);
    const externallyEdited = `${command.initialVersion.content}\n\nA whistle answered.`;
    writeFileSync(originalPath, externallyEdited);
    const edited = openWritingProjectStore({ projectDirectory: destination });
    expect(edited.reconciliation.status).toBe('reconciled');
    expect(edited.reconciliation.changes.map(({ kind }) => kind)).toEqual(['external-edit']);
    expect(edited.artifacts.listVersions(command.artifact.id).at(-1)?.content).toBe(
      externallyEdited,
    );
    edited.close();

    const renamedPath = join(destination, 'drafts/opening.md');
    mkdirSync(dirname(renamedPath), { recursive: true });
    renameSync(originalPath, renamedPath);
    const renamed = openWritingProjectStore({ projectDirectory: destination });
    expect(renamed.reconciliation.status).toBe('reconciled');
    expect(renamed.artifacts.get(command.artifact.id)?.relativePath).toBe('drafts/opening.md');
    renamed.close();

    unlinkSync(renamedPath);
    const missing = openWritingProjectStore({ projectDirectory: destination });
    expect(missing.reconciliation.status).toBe('reconciled');
    expect(missing.artifactFiles.get(command.artifact.id)?.status).toBe('missing');
    missing.close();

    const reopened = openWritingProjectStore({ projectDirectory: destination });
    expect(reopened.reconciliation).toEqual({ status: 'clean', changes: [], issues: [] });
    expect(reopened.artifactFiles.get(command.artifact.id)?.status).toBe('missing');
    expect(readFileSync(join(destination, 'writersblock.json'), 'utf8')).toContain(project.id);
    reopened.close();
  });
});
