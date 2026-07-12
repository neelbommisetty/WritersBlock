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

function modelResult(output: unknown) {
  return {
    content: [{ text: JSON.stringify(output), type: 'text' as const }],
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
      createRuntime(failedModel).run({
        instruction: 'Review the opening.',
        mode: 'review',
        projectId: project.id,
      }),
    ).rejects.toEqual(new ProjectAgentRunError('PROVIDER_UNAVAILABLE', false));
    expect(store.readGraph()).toMatchObject({ agentRuns: [], conversations: [], messages: [] });
    expect(store.artifacts.getVersion(version.id)?.content).toBe(contentBefore);

    const completed = await createRuntime(
      new MockLanguageModelV3({
        doGenerate: modelResult({
          findings: [
            {
              importance: 'medium',
              nextAction: 'Introduce the threat one beat earlier.',
              priority: 1,
              rationale: 'The restrained opening delays the first pressure cue.',
              title: 'Pressure arrives late',
              uncertainty: 'The intended pacing goal is inferred from the request.',
            },
          ],
          summary: 'The opening is restrained but slow to establish pressure.',
        }),
      }),
    ).run({
      instruction: 'Review the opening.',
      mode: 'review',
      projectId: project.id,
      sources: [
        {
          artifactId,
          category: 'selected-text',
          range: { end: content.length, start: 0, unit: 'utf16-code-unit' },
          versionId,
        },
      ],
    });
    expect(completed.citations).toHaveLength(1);
    expect(completed.citations[0]).toMatchObject({
      artifact: { artifactId, versionId },
      artifactTitle: 'Harbor',
      excerpt: content,
    });
    expect(store.artifacts.getVersion(version.id)?.content).toBe(contentBefore);
    session.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    const reopenedGraph = reopened.readGraph();
    expect(reopenedGraph).toMatchObject({
      agentRuns: [{ status: 'succeeded', workflow: { key: 'review', version: '1' } }],
      artifacts: [{ currentVersionId: version.id }],
      conversations: [{ status: 'active' }],
      messages: [{ role: 'writer' }, { role: 'assistant' }],
    });
    expect(reopenedGraph.messages[1]?.content).toMatch(
      /Review summary[\s\S]*Prioritized findings[\s\S]*Next action:/,
    );
    expect(reopenedGraph.messages[1]?.citations[0]).toMatchObject({
      artifact: { artifactId, versionId },
      artifactTitle: 'Harbor',
      excerpt: content,
    });
    expect(reopened.artifacts.getVersion(version.id)?.content).toBe(content);
    reopened.close();
  });
});
