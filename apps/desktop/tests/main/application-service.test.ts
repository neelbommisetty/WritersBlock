import {
  TimestampSchema,
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
  createProjectId,
  createRevisionProposalId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import { createApplicationService } from '../../src/main/application-service.js';
import {
  ProjectAgentRunError,
  type ProjectAgentRuntime,
} from '../../src/main/agent-runtime/project-agent-runtime.js';
import { ProjectSessionArtifactError } from '../../src/main/project-session.js';

const request = () => ({
  artifactId: createArtifactId(),
  baseVersionId: createArtifactVersionId(),
  content: '# Revised',
  projectId: createProjectId(),
  protocolVersion: 1 as const,
  requestId: crypto.randomUUID(),
});

describe('application service artifact workspace', () => {
  it('projects safe history metadata and delegates restore race authority', async () => {
    const projectId = createProjectId();
    const artifactId = createArtifactId();
    const currentVersionId = createArtifactVersionId();
    const sourceVersionId = createArtifactVersionId();
    const resultVersionId = createArtifactVersionId();
    const listArtifactVersions = vi.fn().mockReturnValue({
      artifactId,
      currentVersionId,
      projectId,
      truncated: false,
      versions: [
        {
          createdAt: TimestampSchema.parse('2026-07-12T20:00:00.000Z'),
          current: true,
          ordinal: 2,
          source: { type: 'proposal-acceptance' },
          versionId: currentVersionId,
        },
      ],
    });
    const restoreArtifactVersion = vi.fn().mockResolvedValue({
      artifactId,
      ordinal: 3,
      projectId,
      restoredAt: TimestampSchema.parse('2026-07-12T21:00:00.000Z'),
      sourceVersionId,
      status: 'restored',
      versionId: resultVersionId,
    });
    const service = createApplicationService({
      agentRuntime: { run: vi.fn() },
      getAppVersion: () => '0.1.0',
      session: {
        listArtifactVersions,
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        restoreArtifactVersion,
        saveArtifact: vi.fn(),
      },
    });

    await expect(
      service.listArtifactVersions?.({
        artifactId,
        projectId,
        protocolVersion: 1,
        requestId: crypto.randomUUID(),
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: { versions: [{ source: { type: 'proposal-acceptance' } }] },
    });
    const requestId = crypto.randomUUID();
    await expect(
      service.restoreArtifactVersion?.({
        artifactId,
        expectedCurrentVersionId: currentVersionId,
        projectId,
        protocolVersion: 1,
        requestId,
        sourceVersionId,
      }),
    ).resolves.toMatchObject({
      ok: true,
      requestId,
      value: { ordinal: 3, versionId: resultVersionId },
    });
    expect(restoreArtifactVersion).toHaveBeenCalledWith({
      artifactId,
      expectedCurrentVersionId: currentVersionId,
      projectId,
      sourceVersionId,
    });
  });

  it('delegates only project, proposal, action, and optional rejection reason', async () => {
    const projectId = createProjectId();
    const proposalId = createRevisionProposalId();
    const decideProposal = vi.fn().mockResolvedValue({
      action: 'reject',
      outcome: 'applied',
      proposalId,
      proposalStatus: 'rejected',
    });
    const service = createApplicationService({
      agentRuntime: { run: vi.fn() },
      getAppVersion: () => '0.1.0',
      session: {
        decideProposal,
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });
    const requestId = crypto.randomUUID();

    await expect(
      service.decideProposal({
        action: 'reject',
        projectId,
        proposalId,
        protocolVersion: 1,
        reason: 'Not the voice I want.',
        requestId,
      }),
    ).resolves.toMatchObject({ ok: true, requestId, value: { proposalStatus: 'rejected' } });
    expect(decideProposal).toHaveBeenCalledWith({
      action: 'reject',
      projectId,
      proposalId,
      reason: 'Not the voice I want.',
    });
  });

  it('keeps the project agent runtime main-only while delegating the product call', async () => {
    const output = {
      assistantMessageId: createMessageId(),
      citations: [],
      conversationId: createConversationId(),
      kind: 'response' as const,
      runId: createAgentRunId(),
      text: 'Grounded answer.',
      usage: { inputTokens: 10, outputTokens: 4, totalTokens: 14 },
    };
    const run = vi.fn<ProjectAgentRuntime['run']>().mockResolvedValue(output);
    const service = createApplicationService({
      agentRuntime: { run },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });
    const input = {
      instruction: 'Review this.',
      mode: 'review' as const,
      projectId: createProjectId(),
    };

    await expect(service.runProjectAgent(input)).resolves.toEqual(output);
    expect(run).toHaveBeenCalledWith(input, undefined);
  });

  it('owns one correlated run, maps fixed context authority, and cancels only the exact request', async () => {
    let resolveRun:
      | ((value: {
          assistantMessageId: ReturnType<typeof createMessageId>;
          citations: [];
          conversationId: ReturnType<typeof createConversationId>;
          kind: 'response';
          runId: ReturnType<typeof createAgentRunId>;
          text: string;
          usage: { inputTokens: number; outputTokens: number; totalTokens: number };
        }) => void)
      | undefined;
    let capturedSignal: AbortSignal | undefined;
    const run = vi.fn<ProjectAgentRuntime['run']>((_input, options) => {
      capturedSignal = options?.signal;
      return new Promise((resolve, reject) => {
        resolveRun = resolve;
        options?.signal?.addEventListener(
          'abort',
          () => reject(new ProjectAgentRunError('CANCELLED', true)),
          { once: true },
        );
      });
    });
    const service = createApplicationService({
      agentRuntime: { run },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });
    const projectId = createProjectId();
    const requestId = crypto.randomUUID();
    const context = {
      artifactId: createArtifactId(),
      range: { end: 8, start: 2, unit: 'utf16-code-unit' as const },
      versionId: createArtifactVersionId(),
    };
    const first = service.runAgent({
      context,
      instruction: 'Review this.',
      mode: 'review',
      projectId,
      protocolVersion: 1,
      requestId,
    });
    expect(run).toHaveBeenCalledWith(
      {
        instruction: 'Review this.',
        mode: 'review',
        projectId,
        sources: [{ ...context, category: 'selected-text' }],
      },
      { signal: capturedSignal },
    );

    await expect(
      service.runAgent({
        context: null,
        instruction: 'Concurrent.',
        mode: 'ask',
        projectId,
        protocolVersion: 1,
        requestId: crypto.randomUUID(),
      }),
    ).resolves.toMatchObject({ error: { code: 'RUN_IN_PROGRESS' }, ok: false });
    await expect(
      service.cancelAgent({
        projectId,
        protocolVersion: 1,
        requestId: crypto.randomUUID(),
        targetRequestId: crypto.randomUUID(),
      }),
    ).resolves.toMatchObject({ ok: true, value: { status: 'not-active' } });
    expect(capturedSignal?.aborted).toBe(false);

    await expect(
      service.cancelAgent({
        projectId,
        protocolVersion: 1,
        requestId: crypto.randomUUID(),
        targetRequestId: requestId,
      }),
    ).resolves.toMatchObject({ ok: true, value: { status: 'cancel-requested' } });
    expect(capturedSignal?.aborted).toBe(true);
    resolveRun?.({
      assistantMessageId: createMessageId(),
      citations: [],
      conversationId: createConversationId(),
      kind: 'response',
      runId: createAgentRunId(),
      text: 'Too late.',
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    });
    await expect(first).resolves.toMatchObject({ error: { code: 'CANCELLED' }, ok: false });
  });

  it('projects one revision proposal without exposing main-only provenance', async () => {
    const projectId = createProjectId();
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const proposal = {
      artifactId,
      artifactTitle: 'Opening',
      baseVersionId: versionId,
      originalText: 'The harbor is unsafe.',
      proposalId: createRevisionProposalId(),
      range: { end: 21, start: 0, unit: 'utf16-code-unit' as const },
      rationale: 'A direct warning increases urgency.',
      replacementMarkdown: 'Run. The harbor is unsafe.',
      uncertainty: null,
      status: 'proposed' as const,
    };
    const run = vi.fn<ProjectAgentRuntime['run']>().mockResolvedValue({
      assistantMessageId: createMessageId(),
      citations: [],
      conversationId: createConversationId(),
      kind: 'proposal',
      proposal,
      runId: createAgentRunId(),
      text: 'Revision proposal.',
      usage: { inputTokens: 10, outputTokens: 4, totalTokens: 14 },
    });
    const service = createApplicationService({
      agentRuntime: { run },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });
    const requestId = crypto.randomUUID();

    const result = await service.runAgent({
      context: { artifactId, range: proposal.range, versionId },
      instruction: 'Increase urgency.',
      mode: 'revise',
      projectId,
      protocolVersion: 1,
      requestId,
    });

    expect(run.mock.calls[0]?.[0]).toEqual({
      instruction: 'Increase urgency.',
      mode: 'revise',
      projectId,
      sources: [
        {
          artifactId,
          category: 'selected-text',
          range: proposal.range,
          versionId,
        },
      ],
    });
    expect(run.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(result).toMatchObject({
      ok: true,
      requestId,
      value: { kind: 'proposal', proposal },
    });
    expect(JSON.stringify(result)).not.toMatch(/fingerprint|contentHash|provider|model/iu);
  });

  it('maps runtime failures to bounded recovery actions', async () => {
    const service = createApplicationService({
      agentRuntime: {
        run: vi.fn().mockRejectedValue(new ProjectAgentRunError('CONFIGURATION_REQUIRED', false)),
      },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });
    const requestId = crypto.randomUUID();
    await expect(
      service.runAgent({
        context: null,
        instruction: 'Review this.',
        mode: 'review',
        projectId: createProjectId(),
        protocolVersion: 1,
        requestId,
      }),
    ).resolves.toEqual({
      error: { code: 'CONFIGURATION_REQUIRED', recoveryAction: 'configure-provider', requestId },
      ok: false,
    });
  });

  it('passes exact artifact read and save commands to the project session', async () => {
    const input = request();
    const versionId = createArtifactVersionId();
    const readArtifact = vi.fn().mockReturnValue({
      artifactId: input.artifactId,
      artifactType: { key: 'scene-notes', label: 'Scene notes' },
      availability: 'present',
      content: '# Revised',
      projectId: input.projectId,
      projectState: 'ready',
      status: 'ready',
      title: 'Arrival',
      versionId: input.baseVersionId,
    });
    const saveArtifact = vi.fn().mockResolvedValue({
      artifactId: input.artifactId,
      projectId: input.projectId,
      savedAt: '2026-07-12T05:01:00.000Z',
      status: 'saved',
      versionId,
    });
    const service = createApplicationService({
      agentRuntime: { run: vi.fn() },
      getAppVersion: () => '0.1.0',
      session: { listProjectArtifacts: vi.fn(), readArtifact, saveArtifact },
    });

    await expect(
      service.readArtifact({
        artifactId: input.artifactId,
        projectId: input.projectId,
        protocolVersion: 1,
        requestId: input.requestId,
      }),
    ).resolves.toMatchObject({ ok: true, value: { artifactId: input.artifactId } });
    expect(readArtifact).toHaveBeenCalledWith({
      artifactId: input.artifactId,
      projectId: input.projectId,
    });

    await expect(service.saveArtifact(input)).resolves.toMatchObject({
      ok: true,
      requestId: input.requestId,
      value: { versionId },
    });
    expect(saveArtifact).toHaveBeenCalledWith({
      artifactId: input.artifactId,
      baseVersionId: input.baseVersionId,
      content: input.content,
      projectId: input.projectId,
    });
  });

  it.each([
    ['STALE_VERSION', 'reopen-project'],
    ['PROJECT_NEEDS_REVIEW', 'review-files-and-reopen'],
    ['INTERNAL_ERROR', 'retry'],
  ] as const)('maps %s to bounded recovery copy inputs', async (code, recoveryAction) => {
    const input = request();
    const service = createApplicationService({
      agentRuntime: { run: vi.fn() },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn().mockRejectedValue(new ProjectSessionArtifactError(code)),
      },
    });

    await expect(service.saveArtifact(input)).resolves.toEqual({
      error: { code, recoveryAction, requestId: input.requestId },
      ok: false,
    });
  });
});
