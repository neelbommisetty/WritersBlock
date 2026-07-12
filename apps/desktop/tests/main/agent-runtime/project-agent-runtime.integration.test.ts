import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { APICallError, type LanguageModel } from 'ai';
import { MockLanguageModelV3 } from 'ai/test';
import {
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  ProjectSchema,
  TimestampSchema,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  hashContent,
} from '@writers-block/writing-project-domain';
import {
  createWritingProjectStore,
  openWritingProjectStore,
} from '@writers-block/writing-project-store';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createProjectAgentRuntime,
  ProjectAgentRunError,
} from '../../../src/main/agent-runtime/project-agent-runtime.js';
import type { AgentModelProviderRegistry } from '../../../src/main/agent-runtime/model-provider-registry.js';
import { createProjectSession } from '../../../src/main/project-session.js';

const directories: string[] = [];
const createdAt = TimestampSchema.parse('2026-07-12T21:30:00.000Z');

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

function modelResult(text: string) {
  return {
    content: [{ text, type: 'text' as const }],
    finishReason: { raw: 'stop', unified: 'stop' as const },
    usage: {
      inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 9, total: 9 },
      outputTokens: { reasoning: 0, text: 3, total: 3 },
    },
    warnings: [],
  };
}

function registry(model: LanguageModel): AgentModelProviderRegistry {
  return {
    resolve: () => ({
      languageModel: model,
      providerOptions: { openai: { parallelToolCalls: false, store: false } },
      reference: { model: 'gpt-5.4-mini', provider: 'openai' },
    }),
  };
}

describe('project agent runtime with the real project store', () => {
  it('leaves canonical content unchanged on failure and reopens successful history', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'writersblock-agent-runtime-'));
    directories.push(directory);
    const project = ProjectSchema.parse({
      createdAt,
      description: null,
      id: createProjectId(),
      kind: 'project',
      name: 'Harbor novel',
      schemaVersion: 1,
      updatedAt: createdAt,
    });
    const store = createWritingProjectStore({ projectDirectory: directory, project });
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const content = '# Harbor\n\nThe bell sounded once.';
    const version = ArtifactVersionSchema.parse({
      artifactId,
      content,
      contentHash: hashContent(content),
      createdAt,
      id: versionId,
      kind: 'artifact-version',
      ordinal: 1,
      origin: { type: 'writer-edit' },
      parentVersionId: null,
      projectId: project.id,
      schemaVersion: 1,
    });
    const artifact = ArtifactSchema.parse({
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      canonicalStatus: 'canonical',
      createdAt,
      currentVersionId: version.id,
      id: artifactId,
      kind: 'artifact',
      lifecycleStatus: 'active',
      projectId: project.id,
      relativePath: 'harbor.md',
      schemaVersion: 1,
      title: 'Harbor',
      updatedAt: createdAt,
    });
    await store.createArtifact({ artifact, initialVersion: version });
    const session = createProjectSession();
    session.activate(store);
    const failedModel = new MockLanguageModelV3({
      doGenerate: () =>
        Promise.reject(
          new APICallError({
            isRetryable: false,
            message: 'provider failed with private content',
            requestBodyValues: { content: 'private' },
            statusCode: 503,
            url: 'https://api.openai.com/private',
          }),
        ),
    });
    const createRuntime = (model: LanguageModel) =>
      createProjectAgentRuntime({
        createProjectReadTools: (id) => session.createProjectReadTools(id),
        models: registry(model),
        now: (() => {
          const values = ['2026-07-12T21:31:00.000Z', '2026-07-12T21:31:01.000Z'];
          return () => values.shift() ?? '2026-07-12T21:31:01.000Z';
        })(),
        recordAgentExchange: (id, command) => session.recordAgentExchange(id, command),
      });
    const contentBefore = store.artifacts.getVersion(version.id)?.content;

    await expect(
      createRuntime(failedModel).run({ instruction: 'Review the opening.', projectId: project.id }),
    ).rejects.toEqual(new ProjectAgentRunError('PROVIDER_UNAVAILABLE', false));
    expect(store.readGraph()).toMatchObject({ agentRuns: [], conversations: [], messages: [] });
    expect(store.artifacts.getVersion(version.id)?.content).toBe(contentBefore);

    await createRuntime(
      new MockLanguageModelV3({ doGenerate: modelResult('The opening is restrained.') }),
    ).run({ instruction: 'Review the opening.', projectId: project.id });
    expect(store.artifacts.getVersion(version.id)?.content).toBe(contentBefore);
    session.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.readGraph()).toMatchObject({
      agentRuns: [{ status: 'succeeded' }],
      artifacts: [{ currentVersionId: version.id }],
      conversations: [{ status: 'active' }],
      messages: [{ role: 'writer' }, { content: 'The opening is restrained.', role: 'assistant' }],
    });
    expect(reopened.artifacts.getVersion(version.id)?.content).toBe(content);
    reopened.close();
  });
});
