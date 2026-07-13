import { APICallError, type LanguageModel } from 'ai';
import { MockLanguageModelV3, mockValues } from 'ai/test';
import {
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
  computeProposalFingerprint,
  hashContent,
} from '@writers-block/writing-project-domain';
import { ProjectStoreError } from '@writers-block/writing-project-store';
import { describe, expect, it, vi } from 'vitest';

import {
  createProjectAgentRuntime,
  ProjectAgentRunError,
  type ProjectAgentRuntimeDependencies,
} from '../../../src/main/agent-runtime/project-agent-runtime.js';
import type { AgentModelProviderRegistry } from '../../../src/main/agent-runtime/model-provider-registry.js';
import { createAgentModelProviderRegistry } from '../../../src/main/agent-runtime/model-provider-registry.js';
import {
  ProjectReadToolError,
  type ProjectReadTools,
} from '../../../src/main/agent-tools/project-read-tools.js';

const projectId = createProjectId();
const artifactId = createArtifactId();
const versionId = createArtifactVersionId();
type MockGenerateResult = Awaited<ReturnType<MockLanguageModelV3['doGenerate']>>;

function usage(input = 11, output = 5) {
  return {
    inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: input, total: input },
    outputTokens: { reasoning: 0, text: output, total: output },
  };
}

function structuredResponse(output: unknown): MockGenerateResult {
  return {
    content: [{ text: JSON.stringify(output), type: 'text' as const }],
    finishReason: { raw: 'stop', unified: 'stop' as const },
    usage: usage(),
    warnings: [],
  };
}

function answeredAsk(answer: string) {
  return {
    answer,
    confirmedFacts: [answer],
    likelyInterpretations: [],
    question: null,
    status: 'answered',
    uncertainties: [],
    uncertainty: null,
  } as const;
}

function modelWithResponses(...responses: MockGenerateResult[]): MockLanguageModelV3 {
  const next = mockValues<MockGenerateResult>(...responses);
  return new MockLanguageModelV3({ doGenerate: () => Promise.resolve(next()) });
}

function modelRegistry(model: LanguageModel): AgentModelProviderRegistry {
  return {
    resolve: () => ({
      languageModel: model,
      providerOptions: { openai: { parallelToolCalls: false, store: false } },
      reference: { model: 'gpt-5.4-mini', provider: 'openai' },
    }),
  };
}

function projectTools() {
  const listArtifacts = vi.fn<ProjectReadTools['listArtifacts']>(() => ({
    artifacts: [
      {
        artifactId,
        artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
        availability: 'present' as const,
        title: 'Harbor opening',
        versionId,
      },
    ],
    truncated: false,
  }));
  const readArtifact = vi.fn<ProjectReadTools['readArtifact']>(() => ({
    artifactId,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    availability: 'present' as const,
    range: { end: 4, start: 0, unit: 'utf16-code-unit' as const },
    text: 'café',
    title: 'Harbor opening',
    totalUtf16Length: 4,
    truncated: false,
    versionId,
  }));
  const searchProject = vi.fn<ProjectReadTools['searchProject']>(() => ({
    results: [],
    truncated: false,
  }));
  return {
    listArtifacts,
    readArtifact,
    searchProject,
  };
}

function timestamps() {
  const values = ['2026-07-12T21:00:00.000Z', '2026-07-12T21:00:01.000Z'];
  return () => values.shift() ?? '2026-07-12T21:00:01.000Z';
}

function exchangeRecorder() {
  return vi.fn<ProjectAgentRuntimeDependencies['recordAgentExchange']>(() => Promise.resolve());
}

describe('project-scoped AI SDK runtime', () => {
  it('maps missing main-process credentials without starting provider or persistence work', async () => {
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => projectTools(),
      models: createAgentModelProviderRegistry({ readOpenAIApiKey: () => undefined }),
      recordAgentExchange,
    });

    await expect(
      runtime.run({ instruction: 'Review this.', mode: 'review', projectId }),
    ).rejects.toEqual(new ProjectAgentRunError('CONFIGURATION_REQUIRED', false));
    expect(recordAgentExchange).not.toHaveBeenCalled();
  });

  it('persists one successful grounded exchange and returns bounded total usage', async () => {
    const model = new MockLanguageModelV3({
      doGenerate: structuredResponse(answeredAsk('Grounded answer.')),
    });
    const tools = projectTools();
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => tools,
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    const result = await runtime.run({
      instruction: 'What happens at the harbor?',
      mode: 'ask',
      projectId,
      sources: [
        {
          artifactId,
          category: 'selected-text',
          range: { end: 4, start: 0, unit: 'utf16-code-unit' },
          versionId,
        },
      ],
    });

    expect(result).toMatchObject({
      kind: 'response',
      citations: [
        {
          artifact: {
            artifactId,
            range: { end: 4, start: 0, unit: 'utf16-code-unit' },
            versionId,
          },
          artifactTitle: 'Harbor opening',
          excerpt: 'café',
        },
      ],
      usage: { inputTokens: 11, outputTokens: 5, totalTokens: 16 },
    });
    expect(result.text).toContain('Grounded answer.');
    expect(recordAgentExchange).toHaveBeenCalledOnce();
    const command = recordAgentExchange.mock.calls[0]?.[1];
    if (command === undefined) throw new Error('Expected a recorded exchange.');
    expect(command?.run.sourceManifest).toEqual([
      {
        category: 'selected-text',
        contentHash: hashContent('café'),
        source: {
          artifactId,
          range: { end: 4, start: 0, unit: 'utf16-code-unit' },
          versionId,
        },
      },
    ]);
    expect(command?.assistantMessage.provenance).toMatchObject({
      model: { model: 'gpt-5.4-mini', provider: 'openai' },
      runId: command.run.id,
      workflow: { key: 'ask', version: '1' },
    });
    expect(command.run.workflow).toEqual({ key: 'ask', version: '1' });
    expect(command?.assistantMessage.citations).toEqual(result.citations);
    expect(JSON.stringify(result)).not.toMatch(/api|prompt|provider|path/iu);
  });

  it('builds and persists one immutable proposal from a current selected range', async () => {
    const model = modelWithResponses(
      structuredResponse({
        rationale: 'The shorter line makes the warning immediate.',
        replacementMarkdown: 'Run from the harbor.',
        uncertainty: null,
      }),
    );
    const tools = projectTools();
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => tools,
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    const result = await runtime.run({
      instruction: 'Make this warning more immediate.',
      mode: 'revise',
      projectId,
      sources: [
        {
          artifactId,
          category: 'selected-text',
          range: { end: 4, start: 0, unit: 'utf16-code-unit' },
          versionId,
        },
      ],
    });

    expect(tools.readArtifact).toHaveBeenCalledWith(
      { artifactId, range: { end: 4, start: 0, unit: 'utf16-code-unit' }, versionId },
      { requireCurrent: true, signal: undefined },
    );
    expect(result).toMatchObject({
      kind: 'proposal',
      proposal: {
        artifactId,
        artifactTitle: 'Harbor opening',
        baseVersionId: versionId,
        originalText: 'café',
        range: { end: 4, start: 0, unit: 'utf16-code-unit' },
        rationale: 'The shorter line makes the warning immediate.',
        replacementMarkdown: 'Run from the harbor.',
        uncertainty: null,
        status: 'proposed',
      },
    });
    expect(recordAgentExchange).toHaveBeenCalledOnce();
    const command = recordAgentExchange.mock.calls[0]?.[1];
    if (command?.revisionProposal === undefined) throw new Error('Expected a proposal exchange.');
    expect(command.revisionProposal).toMatchObject({
      baseVersionId: versionId,
      citations: result.citations,
      instruction: 'Make this warning more immediate.',
      provenance: { runId: command.run.id },
      status: 'proposed',
      targetArtifactId: artifactId,
      targetRange: { end: 4, start: 0, unit: 'utf16-code-unit' },
    });
    expect(command.revisionProposal.hunks).toEqual([
      expect.objectContaining({
        baseVersionId: versionId,
        ordinal: 0,
        originalText: 'café',
        originalTextHash: hashContent('café'),
        replacementMarkdown: 'Run from the harbor.',
      }),
    ]);
    expect(command.revisionProposal.fingerprint).toBe(
      computeProposalFingerprint(command.revisionProposal),
    );
    expect(command.assistantMessage.citations).toEqual(command.revisionProposal.citations);
  });

  it('rejects stale, missing-selection, and unchanged revisions without persistence', async () => {
    const model = modelWithResponses(
      structuredResponse({
        rationale: 'No effective change.',
        replacementMarkdown: 'café',
        uncertainty: null,
      }),
    );
    const tools = projectTools();
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => tools,
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    await expect(
      runtime.run({ instruction: 'Change this.', mode: 'revise', projectId }),
    ).rejects.toEqual(new ProjectAgentRunError('INVALID_REQUEST', false));
    expect(model.doGenerateCalls).toHaveLength(0);

    tools.readArtifact.mockImplementationOnce(() => {
      throw new ProjectReadToolError('STALE_PROJECT');
    });
    await expect(
      runtime.run({
        instruction: 'Change this.',
        mode: 'revise',
        projectId,
        sources: [
          {
            artifactId,
            category: 'selected-text',
            range: { end: 4, start: 0, unit: 'utf16-code-unit' },
            versionId,
          },
        ],
      }),
    ).rejects.toEqual(new ProjectAgentRunError('STALE_PROJECT', true));
    expect(model.doGenerateCalls).toHaveLength(0);

    await expect(
      runtime.run({
        instruction: 'Change this.',
        mode: 'revise',
        projectId,
        sources: [
          {
            artifactId,
            category: 'selected-text',
            range: { end: 4, start: 0, unit: 'utf16-code-unit' },
            versionId,
          },
        ],
      }),
    ).rejects.toEqual(new ProjectAgentRunError('PROVIDER_RESPONSE_INVALID', true));
    expect(recordAgentExchange).not.toHaveBeenCalled();
  });

  it('discards a generated proposal when the base changes before the atomic write', async () => {
    const model = modelWithResponses(
      structuredResponse({
        rationale: 'Increase urgency.',
        replacementMarkdown: 'Run from the harbor.',
        uncertainty: null,
      }),
    );
    const recordAgentExchange = vi
      .fn<ProjectAgentRuntimeDependencies['recordAgentExchange']>()
      .mockRejectedValue(new ProjectStoreError('write-conflict'));
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => projectTools(),
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    await expect(
      runtime.run({
        instruction: 'Change this.',
        mode: 'revise',
        projectId,
        sources: [
          {
            artifactId,
            category: 'selected-text',
            range: { end: 4, start: 0, unit: 'utf16-code-unit' },
            versionId,
          },
        ],
      }),
    ).rejects.toEqual(new ProjectAgentRunError('STALE_PROJECT', true));
    expect(recordAgentExchange).toHaveBeenCalledOnce();
  });

  it('rejects an answered Ask without collected project evidence but permits clarification', async () => {
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => projectTools(),
      models: modelRegistry(
        modelWithResponses(
          structuredResponse(answeredAsk('The harbor is compromised.')),
          structuredResponse({
            answer: null,
            confirmedFacts: [],
            likelyInterpretations: [],
            question: 'Which harbor scene do you mean?',
            status: 'needs-clarification',
            uncertainties: [],
            uncertainty: 'No source passage was identified.',
          }),
        ),
      ),
      now: timestamps(),
      recordAgentExchange,
    });

    await expect(
      runtime.run({ instruction: 'What happens?', mode: 'ask', projectId }),
    ).rejects.toEqual(new ProjectAgentRunError('PROVIDER_RESPONSE_INVALID', true));
    expect(recordAgentExchange).not.toHaveBeenCalled();

    const clarification = await runtime.run({
      instruction: 'What happens?',
      mode: 'ask',
      projectId,
    });
    expect(clarification.citations).toEqual([]);
    expect(clarification.text).toContain('Clarification needed');
    expect(recordAgentExchange).toHaveBeenCalledOnce();
  });

  it('lets AI SDK own the tool loop and records exact read evidence', async () => {
    const model = modelWithResponses(
      {
        content: [
          {
            input: JSON.stringify({ artifactId, versionId }),
            toolCallId: 'call-1',
            toolName: 'read_project_artifact',
            type: 'tool-call',
          },
        ],
        finishReason: { raw: 'tool_calls', unified: 'tool-calls' },
        usage: usage(7, 2),
        warnings: [],
      },
      structuredResponse(answeredAsk('The harbor opens the scene.')),
    );
    const tools = projectTools();
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => tools,
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    const result = await runtime.run({
      instruction: 'Summarize the opening.',
      mode: 'ask',
      projectId,
    });

    expect(result.text).toContain('The harbor opens the scene.');
    expect(tools.readArtifact).toHaveBeenCalledOnce();
    expect(tools.readArtifact.mock.calls[0]?.[0]).toEqual({ artifactId, versionId });
    const toolOptions = tools.readArtifact.mock.calls[0]?.[1];
    expect(toolOptions?.signal).toBeInstanceOf(AbortSignal);
    const command = recordAgentExchange.mock.calls[0]?.[1];
    if (command === undefined) throw new Error('Expected a recorded exchange.');
    expect(command.run.sourceManifest).toEqual([
      expect.objectContaining({
        category: 'citation',
        contentHash: hashContent('café'),
      }),
    ]);
    expect(command.assistantMessage.citations).toEqual([
      expect.objectContaining({
        artifactTitle: 'Harbor opening',
        excerpt: 'café',
      }),
    ]);
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(model.doGenerateCalls[0]?.tools).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'list_project_artifacts', strict: false }),
        expect.objectContaining({ name: 'read_project_artifact', strict: false }),
        expect.objectContaining({ name: 'search_project', strict: false }),
      ]),
    );
  });

  it('maps provider failure safely, writes no history, and permits a fresh retry', async () => {
    let calls = 0;
    const model = new MockLanguageModelV3({
      doGenerate: (): Promise<MockGenerateResult> => {
        calls += 1;
        if (calls === 1) {
          throw new APICallError({
            isRetryable: false,
            message: '/private/project provider response body',
            requestBodyValues: { prompt: 'private' },
            statusCode: 503,
            url: 'https://api.openai.com/private',
          });
        }
        return Promise.resolve(
          structuredResponse({
            answer: null,
            confirmedFacts: [],
            likelyInterpretations: [],
            question: 'Which part should I review?',
            status: 'needs-clarification',
            uncertainties: [],
            uncertainty: 'No review target was provided.',
          }),
        );
      },
    });
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => projectTools(),
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    await expect(
      runtime.run({ instruction: 'Review this.', mode: 'ask', projectId }),
    ).rejects.toEqual(new ProjectAgentRunError('PROVIDER_UNAVAILABLE', false));
    expect(recordAgentExchange).not.toHaveBeenCalled();

    const retried = await runtime.run({
      instruction: 'Review this.',
      mode: 'ask',
      projectId,
    });
    expect(retried.text).toContain('Clarification needed');
    expect(recordAgentExchange).toHaveBeenCalledOnce();
  });

  it('cancels before provider work and rejects a project switch during tool execution', async () => {
    const model = modelWithResponses(
      {
        content: [
          {
            input: JSON.stringify({ artifactId, versionId }),
            toolCallId: 'call-stale',
            toolName: 'read_project_artifact',
            type: 'tool-call',
          },
        ],
        finishReason: { raw: 'tool_calls', unified: 'tool-calls' },
        usage: usage(),
        warnings: [],
      },
      structuredResponse({
        findings: [
          {
            importance: 'high',
            nextAction: 'Discard this response.',
            priority: 1,
            rationale: 'The project changed while evidence was being gathered.',
            title: 'Stale evidence',
            uncertainty: null,
          },
        ],
        summary: 'Should be discarded.',
      }),
    );
    const tools = projectTools();
    tools.readArtifact.mockImplementation(() => {
      throw new ProjectReadToolError('STALE_PROJECT');
    });
    const recordAgentExchange = exchangeRecorder();
    const runtime = createProjectAgentRuntime({
      createProjectReadTools: () => tools,
      models: modelRegistry(model),
      now: timestamps(),
      recordAgentExchange,
    });

    const controller = new AbortController();
    controller.abort();
    await expect(
      runtime.run(
        { instruction: 'Review this.', mode: 'review', projectId },
        { signal: controller.signal },
      ),
    ).rejects.toEqual(new ProjectAgentRunError('CANCELLED', true));
    expect(model.doGenerateCalls).toHaveLength(0);

    await expect(
      runtime.run({ instruction: 'Review this.', mode: 'review', projectId }),
    ).rejects.toEqual(new ProjectAgentRunError('STALE_PROJECT', true));
    expect(recordAgentExchange).not.toHaveBeenCalled();
  });
});
