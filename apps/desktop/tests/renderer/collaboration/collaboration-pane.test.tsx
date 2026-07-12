import {
  BUILTIN_ARTIFACT_TYPES,
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
  createProjectId,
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
      onRun={vi.fn()}
      state={state}
    />,
  );
}

describe('collaboration pane', () => {
  it('shows saved artifact context, complete result, and navigable citation ranges', () => {
    const markup = render({
      instruction: 'Explain this warning.',
      lastCompleted: {
        instruction: 'Explain this warning.',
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
  });

  it('shows a cancel action while working and keeps generic failure copy', () => {
    const working = render({
      instruction: 'Review this passage.',
      run: {
        cancellationRequested: false,
        requestToken: 7,
        status: 'working',
        submittedInstruction: 'Review this passage.',
      },
    });
    expect(working).toContain('Working on your request…');
    expect(working).toContain('>Cancel</button>');

    const failed = render({
      instruction: 'Review this passage.',
      run: { reason: 'AUTHENTICATION_FAILED', retryable: false, status: 'failed' },
    });
    expect(failed).toContain('The request is unavailable right now.');
    for (const sensitive of ['AUTHENTICATION_FAILED', 'provider', 'API key', '/Users/']) {
      expect(failed).not.toContain(sensitive);
    }
  });
});
