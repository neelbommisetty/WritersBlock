import {
  BUILTIN_ARTIFACT_TYPES,
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
  createProjectId,
  createRevisionProposalId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import type { DecideProposalResult, RunAgentResult } from '../../../src/contracts/collaboration.js';
import { createCollaborationController } from '../../../src/renderer/state/collaboration-controller.js';
import {
  collaborationReducer,
  type CollaborationState,
} from '../../../src/renderer/state/collaboration-state.js';

const projectId = createProjectId();
const artifactId = createArtifactId();
const versionId = createArtifactVersionId();
const artifact = {
  artifact: {
    artifactId,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    availability: 'present' as const,
    content: 'The harbor warning appears here.',
    projectId,
    projectState: 'ready' as const,
    status: 'ready' as const,
    title: 'Opening',
    versionId,
  },
  draft: 'The harbor warning appears here.',
  save: { status: 'saved' as const },
  selection: { end: 18, start: 4, text: 'harbor warning', unit: 'utf16-code-unit' as const },
  status: 'ready' as const,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('collaboration controller', () => {
  it('submits the saved selected range and accepts only its correlated result', async () => {
    let state: CollaborationState = {
      instruction: '  Explain this warning.  ',
      mode: 'ask',
      run: { status: 'idle' },
    };
    const requestId = '00000000-0000-4000-8000-000000000001';
    const api = {
      cancelAgent: vi.fn(),
      runAgent: vi.fn().mockResolvedValue({
        ok: true,
        requestId,
        value: {
          assistantMessageId: createMessageId(),
          citations: [
            {
              artifactId,
              artifactTitle: 'Opening',
              range: { end: 18, start: 4, unit: 'utf16-code-unit' },
              versionId,
            },
          ],
          conversationId: createConversationId(),
          kind: 'response',
          runId: createAgentRunId(),
          status: 'completed',
          text: 'The warning establishes the risk.',
        },
      }),
    };
    const controller = createCollaborationController({
      api,
      createRequestId: () => requestId,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
    });

    await controller.run();

    expect(api.runAgent).toHaveBeenCalledWith({
      context: {
        artifactId,
        range: { end: 18, start: 4, unit: 'utf16-code-unit' },
        versionId,
      },
      instruction: 'Explain this warning.',
      mode: 'ask',
      projectId,
      protocolVersion: 1,
      requestId,
    });
    expect(state).toMatchObject({
      lastCompleted: { instruction: 'Explain this warning.', mode: 'ask' },
      run: { status: 'completed' },
    });
  });

  it('requests cancellation and ignores a late completion after cancellation settles', async () => {
    let state: CollaborationState = {
      instruction: 'Review this warning.',
      mode: 'review',
      run: { status: 'idle' },
    };
    const runRequestId = '00000000-0000-4000-8000-000000000010';
    const cancelRequestId = '00000000-0000-4000-8000-000000000011';
    const runResult = deferred<RunAgentResult>();
    const ids = [runRequestId, cancelRequestId];
    const api = {
      cancelAgent: vi.fn().mockResolvedValue({
        ok: true,
        requestId: cancelRequestId,
        value: { status: 'cancel-requested', targetRequestId: runRequestId },
      }),
      runAgent: vi.fn(() => runResult.promise),
    };
    const controller = createCollaborationController({
      api,
      createRequestId: () => ids.shift()!,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
    });

    const run = controller.run();
    expect(api.runAgent).toHaveBeenCalledWith(expect.objectContaining({ mode: 'review' }));
    await controller.cancel();
    expect(state).toMatchObject({ run: { cancellationRequested: true, status: 'working' } });
    expect(api.cancelAgent).toHaveBeenCalledWith(
      expect.objectContaining({ targetRequestId: runRequestId }),
    );

    runResult.resolve({
      error: { code: 'CANCELLED', recoveryAction: 'retry', requestId: runRequestId },
      ok: false,
    });
    await run;
    expect(state.run.status).toBe('cancelled');
  });

  it('does not run against an unsaved draft', async () => {
    let state: CollaborationState = {
      instruction: 'Review it.',
      mode: 'review',
      run: { status: 'idle' },
    };
    const api = { cancelAgent: vi.fn(), runAgent: vi.fn() };
    const controller = createCollaborationController({
      api,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => ({ ...artifact, save: { status: 'dirty' as const } }),
      getState: () => state,
    });

    await controller.run();
    expect(api.runAgent).not.toHaveBeenCalled();
    expect(state.run.status).toBe('idle');
  });

  it('retries a failed Review without changing its selected mode', async () => {
    let state: CollaborationState = {
      instruction: 'Find the continuity risks.',
      mode: 'review',
      run: { status: 'idle' },
    };
    const requestIds = [
      '00000000-0000-4000-8000-000000000030',
      '00000000-0000-4000-8000-000000000031',
    ];
    const api = {
      cancelAgent: vi.fn(),
      runAgent: vi
        .fn()
        .mockResolvedValueOnce({
          error: {
            code: 'PROVIDER_UNAVAILABLE',
            recoveryAction: 'retry',
            requestId: requestIds[0],
          },
          ok: false,
        })
        .mockResolvedValueOnce({
          ok: true,
          requestId: requestIds[1],
          value: {
            assistantMessageId: createMessageId(),
            citations: [],
            conversationId: createConversationId(),
            kind: 'response',
            runId: createAgentRunId(),
            status: 'completed',
            text: 'The sequence has one continuity risk.',
          },
        }),
    };
    const controller = createCollaborationController({
      api,
      createRequestId: () => requestIds.shift()!,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
    });

    await controller.run();
    expect(state).toMatchObject({ mode: 'review', run: { retryable: true, status: 'failed' } });
    await controller.run();

    expect(api.runAgent).toHaveBeenCalledTimes(2);
    expect(api.runAgent).toHaveBeenNthCalledWith(1, expect.objectContaining({ mode: 'review' }));
    expect(api.runAgent).toHaveBeenNthCalledWith(2, expect.objectContaining({ mode: 'review' }));
    expect(state).toMatchObject({
      lastCompleted: { mode: 'review' },
      mode: 'review',
      run: { status: 'completed' },
    });
  });

  it('cancels an active main run when collaboration state is cleared', async () => {
    let state: CollaborationState = {
      instruction: 'Review it.',
      mode: 'review',
      run: { status: 'idle' },
    };
    const runRequestId = '00000000-0000-4000-8000-000000000020';
    const cancelRequestId = '00000000-0000-4000-8000-000000000021';
    const pending = deferred<RunAgentResult>();
    const ids = [runRequestId, cancelRequestId];
    const api = {
      cancelAgent: vi.fn().mockResolvedValue({
        ok: true,
        requestId: cancelRequestId,
        value: { status: 'cancel-requested', targetRequestId: runRequestId },
      }),
      runAgent: vi.fn(() => pending.promise),
    };
    const controller = createCollaborationController({
      api,
      createRequestId: () => ids.shift()!,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
    });

    void controller.run();
    controller.clear();
    await vi.waitFor(() => expect(api.cancelAgent).toHaveBeenCalledOnce());

    expect(api.cancelAgent).toHaveBeenCalledWith(
      expect.objectContaining({ targetRequestId: runRequestId }),
    );
    expect(state).toEqual({
      decision: { status: 'idle' },
      instruction: '',
      mode: 'ask',
      run: { status: 'idle' },
    });
  });

  it('submits Revise only for a non-empty saved selection and retains the proposal', async () => {
    let state: CollaborationState = {
      instruction: 'Make the warning more immediate.',
      mode: 'revise',
      run: { status: 'idle' },
    };
    const requestId = '00000000-0000-4000-8000-000000000040';
    const api = {
      cancelAgent: vi.fn(),
      runAgent: vi.fn().mockResolvedValue({
        ok: true,
        requestId,
        value: {
          assistantMessageId: createMessageId(),
          citations: [],
          conversationId: createConversationId(),
          kind: 'proposal',
          proposal: {
            artifactId,
            artifactTitle: 'Opening',
            baseVersionId: versionId,
            originalText: 'harbor warning',
            proposalId: createRevisionProposalId(),
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'The shorter warning lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: null,
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One revision proposal.',
        },
      }),
    };
    const controller = createCollaborationController({
      api,
      createRequestId: () => requestId,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
    });

    await controller.run();

    expect(api.runAgent).toHaveBeenCalledWith({
      context: {
        artifactId,
        range: { end: 18, start: 4, unit: 'utf16-code-unit' },
        versionId,
      },
      instruction: 'Make the warning more immediate.',
      mode: 'revise',
      projectId,
      protocolVersion: 1,
      requestId,
    });
    expect(state).toMatchObject({
      lastCompleted: { mode: 'revise', value: { kind: 'proposal' } },
      run: { status: 'completed' },
    });

    state = { instruction: 'Try again.', mode: 'revise', run: { status: 'idle' } };
    const noSelection = {
      ...artifact,
      selection: { end: 0, start: 0, text: '', unit: 'utf16-code-unit' as const },
    };
    const blocked = createCollaborationController({
      api,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => noSelection,
      getState: () => state,
    });
    await blocked.run();
    expect(api.runAgent).toHaveBeenCalledOnce();
  });

  it('guards duplicate whole-proposal decisions and reloads only after acceptance', async () => {
    const proposalId = createRevisionProposalId();
    let state: CollaborationState = {
      decision: { status: 'idle' },
      instruction: 'Tighten it.',
      lastCompleted: {
        instruction: 'Tighten it.',
        mode: 'revise',
        value: {
          assistantMessageId: createMessageId(),
          citations: [],
          conversationId: createConversationId(),
          kind: 'proposal',
          proposal: {
            artifactId,
            artifactTitle: 'Opening',
            baseVersionId: versionId,
            originalText: 'harbor warning',
            proposalId,
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'It lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: null,
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One proposal.',
        },
      },
      mode: 'revise',
      run: { status: 'completed' },
    };
    const requestId = '00000000-0000-4000-8000-000000000050';
    const pending = deferred<DecideProposalResult>();
    const api = {
      cancelAgent: vi.fn(),
      decideProposal: vi.fn(() => pending.promise),
      runAgent: vi.fn(),
    };
    const reloadAcceptedArtifact = vi.fn(() => Promise.resolve());
    const controller = createCollaborationController({
      api,
      createRequestId: () => requestId,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
      reloadAcceptedArtifact,
    });

    const first = controller.decideProposal('accept');
    await controller.decideProposal('accept');
    expect(api.decideProposal).toHaveBeenCalledOnce();
    pending.resolve({
      ok: true,
      requestId,
      value: {
        action: 'accept',
        artifactId,
        outcome: 'applied',
        proposalId,
        proposalStatus: 'accepted',
        versionId: createArtifactVersionId(),
      },
    });
    await first;

    expect(reloadAcceptedArtifact).toHaveBeenCalledOnce();
    expect(state.decision).toEqual({ action: 'accept', outcome: 'applied', status: 'decided' });
  });

  it('keeps a committed acceptance retryable when the canonical artifact reload fails', async () => {
    const proposalId = createRevisionProposalId();
    let state: CollaborationState = {
      decision: { status: 'idle' },
      instruction: 'Tighten it.',
      lastCompleted: {
        instruction: 'Tighten it.',
        mode: 'revise',
        value: {
          assistantMessageId: createMessageId(),
          citations: [],
          conversationId: createConversationId(),
          kind: 'proposal',
          proposal: {
            artifactId,
            artifactTitle: 'Opening',
            baseVersionId: versionId,
            originalText: 'harbor warning',
            proposalId,
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'It lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: null,
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One proposal.',
        },
      },
      mode: 'revise',
      run: { status: 'completed' },
    };
    const requestId = '00000000-0000-4000-8000-000000000051';
    const api = {
      cancelAgent: vi.fn(),
      decideProposal: vi.fn().mockResolvedValue({
        ok: true,
        requestId,
        value: {
          action: 'accept',
          artifactId,
          outcome: 'already-applied',
          proposalId,
          proposalStatus: 'accepted',
          versionId: createArtifactVersionId(),
        },
      } satisfies DecideProposalResult),
      runAgent: vi.fn(),
    };
    const reloadAcceptedArtifact = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('refresh failed'))
      .mockResolvedValueOnce(undefined);
    const controller = createCollaborationController({
      api,
      createRequestId: () => requestId,
      dispatch: (action) => {
        state = collaborationReducer(state, action);
      },
      getArtifactState: () => artifact,
      getState: () => state,
      reloadAcceptedArtifact,
    });

    await controller.decideProposal('accept');
    expect(state.decision).toEqual({
      action: 'accept',
      reason: 'REFRESH_FAILED',
      requestToken: 1,
      retryable: true,
      status: 'failed',
    });

    await controller.decideProposal('accept');
    expect(api.decideProposal).toHaveBeenCalledTimes(2);
    expect(reloadAcceptedArtifact).toHaveBeenCalledTimes(2);
    expect(state.decision).toEqual({
      action: 'accept',
      outcome: 'already-applied',
      status: 'decided',
    });
  });
});
