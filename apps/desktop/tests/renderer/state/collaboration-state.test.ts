import {
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  INITIAL_COLLABORATION_STATE,
  collaborationReducer,
  type CollaborationState,
  type CompletedAgentRunValue,
} from '../../../src/renderer/state/collaboration-state.js';

const completedValue: CompletedAgentRunValue = {
  assistantMessageId: createMessageId(),
  citations: [
    {
      artifactId: createArtifactId(),
      artifactTitle: 'Opening',
      range: { end: 18, start: 4, unit: 'utf16-code-unit' },
      versionId: createArtifactVersionId(),
    },
  ],
  conversationId: createConversationId(),
  kind: 'response' as const,
  runId: createAgentRunId(),
  status: 'completed',
  text: 'The answer is grounded in the opening.',
};

function completeRun(state: CollaborationState, requestToken: number): CollaborationState {
  const started = collaborationReducer(state, {
    requestToken,
    submittedInstruction: state.instruction,
    submittedMode: state.mode,
    type: 'collaboration-run-started',
  });
  return collaborationReducer(started, {
    requestToken,
    type: 'collaboration-run-succeeded',
    value: completedValue,
  });
}

describe('collaboration state', () => {
  it('preserves the last completed result through later work, cancellation, and failure', () => {
    let state = collaborationReducer(INITIAL_COLLABORATION_STATE, {
      instruction: 'Where is the harbor warning established?',
      type: 'collaboration-instruction-changed',
    });
    state = completeRun(state, 1);
    const completed = state.lastCompleted;

    state = collaborationReducer(state, {
      instruction: 'Review the next passage.',
      type: 'collaboration-instruction-changed',
    });
    state = collaborationReducer(state, {
      requestToken: 2,
      submittedInstruction: state.instruction,
      submittedMode: state.mode,
      type: 'collaboration-run-started',
    });
    expect(state.lastCompleted).toBe(completed);
    state = collaborationReducer(state, {
      requestToken: 2,
      type: 'collaboration-cancellation-requested',
    });
    state = collaborationReducer(state, {
      requestToken: 2,
      type: 'collaboration-run-cancelled',
    });
    expect(state).toMatchObject({ lastCompleted: completed, run: { status: 'cancelled' } });

    state = collaborationReducer(state, {
      requestToken: 3,
      submittedInstruction: state.instruction,
      submittedMode: state.mode,
      type: 'collaboration-run-started',
    });
    state = collaborationReducer(state, {
      reason: 'PROVIDER_UNAVAILABLE',
      requestToken: 3,
      retryable: true,
      type: 'collaboration-run-failed',
    });
    expect(state).toMatchObject({ lastCompleted: completed, run: { status: 'failed' } });
  });

  it('suppresses stale and duplicate terminal actions by request token', () => {
    let state = collaborationReducer(
      { instruction: 'Inspect this passage.', mode: 'ask', run: { status: 'idle' } },
      {
        requestToken: 4,
        submittedInstruction: 'Inspect this passage.',
        submittedMode: 'ask',
        type: 'collaboration-run-started',
      },
    );
    const working = state;
    state = collaborationReducer(state, {
      requestToken: 3,
      type: 'collaboration-run-succeeded',
      value: completedValue,
    });
    expect(state).toBe(working);

    state = collaborationReducer(state, {
      requestToken: 4,
      type: 'collaboration-run-succeeded',
      value: completedValue,
    });
    const completed = state;
    state = collaborationReducer(state, {
      reason: 'INTERNAL_ERROR',
      requestToken: 4,
      retryable: false,
      type: 'collaboration-run-failed',
    });
    expect(state).toBe(completed);
  });

  it('defaults to Ask and stores the submitted mode with the completed result', () => {
    expect(INITIAL_COLLABORATION_STATE.mode).toBe('ask');

    let state = collaborationReducer(INITIAL_COLLABORATION_STATE, {
      mode: 'review',
      type: 'collaboration-mode-changed',
    });
    state = collaborationReducer(state, {
      instruction: 'Review this warning.',
      type: 'collaboration-instruction-changed',
    });
    state = collaborationReducer(state, {
      requestToken: 8,
      submittedInstruction: state.instruction,
      submittedMode: state.mode,
      type: 'collaboration-run-started',
    });
    const working = state;
    state = collaborationReducer(state, {
      mode: 'ask',
      type: 'collaboration-mode-changed',
    });
    expect(state).toBe(working);

    state = collaborationReducer(state, {
      requestToken: 8,
      type: 'collaboration-run-succeeded',
      value: completedValue,
    });
    expect(state.lastCompleted?.mode).toBe('review');

    state = collaborationReducer(state, { type: 'collaboration-cleared' });
    expect(state).toEqual(INITIAL_COLLABORATION_STATE);
  });
});
