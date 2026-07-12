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
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { CollaborationPane } from '../../../src/renderer/collaboration/collaboration-pane.js';
import type { CollaborationState } from '../../../src/renderer/state/collaboration-state.js';

const artifactId = createArtifactId();
const versionId = createArtifactVersionId();
const artifact = {
  artifact: {
    artifactId,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    availability: 'present' as const,
    content: 'The harbor warning appears here.',
    projectId: createProjectId(),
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

function render(state: CollaborationState): string {
  return renderToStaticMarkup(
    <CollaborationPane
      artifact={artifact}
      onCancel={vi.fn()}
      onCitationNavigate={vi.fn()}
      onInstructionChange={vi.fn()}
      onModeChange={vi.fn()}
      onRun={vi.fn()}
      state={state}
    />,
  );
}

describe('collaboration pane', () => {
  it('shows saved artifact context, complete result, and navigable citation ranges', () => {
    const markup = render({
      instruction: 'Explain this warning.',
      mode: 'ask',
      lastCompleted: {
        instruction: 'Explain this warning.',
        mode: 'ask',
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
          text: 'The warning establishes that the harbor is unsafe.',
        },
      },
      run: { status: 'completed' },
    });

    expect(markup).toContain('Active context');
    expect(markup).toContain('Selected range 4–18');
    expect(markup).toContain('The warning establishes that the harbor is unsafe.');
    expect(markup).toContain('<strong>Opening</strong>');
    expect(markup).toContain('Range 4–18');
    expect(markup).toContain('Request completed.');
    expect(markup).toContain('Answer');
    expect(markup).toContain('name="collaboration-mode" checked="" value="ask"');
  });

  it('shows a cancel action while working and keeps generic failure copy', () => {
    const working = render({
      instruction: 'Review this passage.',
      mode: 'review',
      run: {
        cancellationRequested: false,
        requestToken: 7,
        status: 'working',
        submittedInstruction: 'Review this passage.',
        submittedMode: 'review',
      },
    });
    expect(working).toContain('Working on your request…');
    expect(working).toContain('<fieldset class="collaboration-mode" disabled="">');
    expect(working).toContain('>Cancel</button>');

    const failed = render({
      instruction: 'Review this passage.',
      mode: 'review',
      run: { reason: 'AUTHENTICATION_FAILED', retryable: false, status: 'failed' },
    });
    expect(failed).toContain('The request is unavailable right now.');
    for (const sensitive of ['AUTHENTICATION_FAILED', 'provider', 'API key', '/Users/']) {
      expect(failed).not.toContain(sensitive);
    }
  });

  it('presents an accessible Review choice and labels a retained review result', () => {
    const markup = render({
      instruction: 'Find the most important continuity risks.',
      lastCompleted: {
        instruction: 'Find the most important continuity risks.',
        mode: 'review',
        value: {
          assistantMessageId: createMessageId(),
          citations: [],
          conversationId: createConversationId(),
          kind: 'response',
          runId: createAgentRunId(),
          status: 'completed',
          text: '1. The harbor timing is unclear. Next: reconcile the two timestamps.',
        },
      },
      mode: 'review',
      run: { status: 'completed' },
    });

    expect(markup).toContain('<fieldset class="collaboration-mode">');
    expect(markup).toContain('<legend>Request type</legend>');
    expect(markup).toContain('name="collaboration-mode" checked="" value="review"');
    expect(markup).toContain('Request a focused writing review');
    expect(markup).toContain('Review findings');
    expect(markup).toContain('>Review</button>');
  });

  it('shows an immutable revision proposal and derives stale state from the artifact version', () => {
    const markup = render({
      instruction: 'Make the warning more immediate.',
      lastCompleted: {
        instruction: 'Make the warning more immediate.',
        mode: 'revise',
        value: {
          assistantMessageId: createMessageId(),
          citations: [],
          conversationId: createConversationId(),
          kind: 'proposal',
          proposal: {
            artifactId,
            artifactTitle: 'Opening',
            baseVersionId: createArtifactVersionId(),
            originalText: 'harbor warning',
            proposalId: createRevisionProposalId(),
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'The shorter phrase lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: null,
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One revision proposal.',
        },
      },
      mode: 'revise',
      run: { status: 'completed' },
    });

    expect(markup).toContain('value="revise"');
    expect(markup).toContain('Revision proposal');
    expect(markup).toContain('Original selection');
    expect(markup).toContain('harbor warning');
    expect(markup).toContain('Proposed replacement');
    expect(markup).toContain('harbor alarm');
    expect(markup).toContain('Stale proposal');
    expect(markup).toContain('cannot be accepted');
    expect(markup).not.toContain('Accept proposal');
    expect(markup).toContain('Uncertainty');
    expect(markup).toContain('None recorded.');
    expect(markup).not.toContain('Accept all');
    expect(markup).not.toContain('Reject all');
  });

  it('offers one semantic whole-proposal decision for the current saved base', () => {
    const markup = render({
      decision: { status: 'idle' },
      instruction: 'Make the warning more immediate.',
      lastCompleted: {
        instruction: 'Make the warning more immediate.',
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
            proposalId: createRevisionProposalId(),
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'The shorter phrase lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: 'The compressed warning may make the narrator sound less restrained.',
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One revision proposal.',
        },
      },
      mode: 'revise',
      run: { status: 'completed' },
    });

    expect(markup).toContain(
      '<fieldset aria-busy="false" class="collaboration-proposal__decision">',
    );
    expect(markup).toContain('<legend>Proposal decision</legend>');
    expect(markup).toContain('>Reject all</button>');
    expect(markup).toContain('>Accept all</button>');
    expect(markup).toContain('The compressed warning may make the narrator sound less restrained.');
    expect(markup).not.toContain('Accept hunk');
  });

  it('makes a server-confirmed stale proposal dismissible before the artifact refreshes', () => {
    const markup = render({
      decision: {
        action: 'accept',
        reason: 'STALE_PROPOSAL',
        requestToken: 4,
        retryable: false,
        status: 'failed',
      },
      instruction: 'Make the warning more immediate.',
      lastCompleted: {
        instruction: 'Make the warning more immediate.',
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
            proposalId: createRevisionProposalId(),
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'The shorter phrase lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: null,
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One revision proposal.',
        },
      },
      mode: 'revise',
      run: { status: 'completed' },
    });

    expect(markup).toContain('Stale proposal');
    expect(markup).toContain('Dismiss stale proposal');
    expect(markup).toContain('will not rebase or force-accept');
    expect(markup).not.toContain('Accept all');
    expect(markup).not.toContain('Reject all');
  });

  it('keeps a completed acceptance distinct from a stale proposal after the artifact reloads', () => {
    const markup = render({
      decision: { action: 'accept', outcome: 'applied', status: 'decided' },
      instruction: 'Make the warning more immediate.',
      lastCompleted: {
        instruction: 'Make the warning more immediate.',
        mode: 'revise',
        value: {
          assistantMessageId: createMessageId(),
          citations: [],
          conversationId: createConversationId(),
          kind: 'proposal',
          proposal: {
            artifactId,
            artifactTitle: 'Opening',
            baseVersionId: createArtifactVersionId(),
            originalText: 'harbor warning',
            proposalId: createRevisionProposalId(),
            range: { end: 18, start: 4, unit: 'utf16-code-unit' },
            rationale: 'The shorter phrase lands faster.',
            replacementMarkdown: 'harbor alarm',
            uncertainty: null,
            status: 'proposed',
          },
          runId: createAgentRunId(),
          status: 'completed',
          text: 'One revision proposal.',
        },
      },
      mode: 'revise',
      run: { status: 'completed' },
    });

    expect(markup).toContain('Accepted proposal');
    expect(markup).toContain('current immutable artifact version');
    expect(markup).not.toContain('Stale proposal');
    expect(markup).not.toContain('Accept all');
    expect(markup).not.toContain('Reject all');
  });

  it('disables Revise when no passage is selected', () => {
    const markup = renderToStaticMarkup(
      <CollaborationPane
        artifact={{
          ...artifact,
          selection: { end: 0, start: 0, text: '', unit: 'utf16-code-unit' },
        }}
        onCancel={vi.fn()}
        onCitationNavigate={vi.fn()}
        onInstructionChange={vi.fn()}
        onModeChange={vi.fn()}
        onRun={vi.fn()}
        state={{ instruction: 'Revise it.', mode: 'revise', run: { status: 'idle' } }}
      />,
    );

    expect(markup).toContain('Select a saved passage in Work');
    expect(markup).toContain('disabled="" type="submit">Revise');
  });
});
