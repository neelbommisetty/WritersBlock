import { randomUUID } from 'node:crypto';

import {
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
  createProjectId,
  createRevisionProposalId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it } from 'vitest';

import {
  CancelAgentRequestSchema,
  CancelAgentResultSchema,
  DecideProposalRequestSchema,
  DecideProposalResultSchema,
  MAX_PROPOSAL_REJECTION_REASON_CHARACTERS,
  MAX_COLLABORATION_INSTRUCTION_CHARACTERS,
  RunAgentRequestSchema,
  RunAgentResultSchema,
} from '../../src/contracts/collaboration.js';

describe('collaboration IPC contracts', () => {
  it('round-trips bounded run and cancellation payloads through JSON', () => {
    const requestId = randomUUID();
    const projectId = createProjectId();
    const targetRequestId = randomUUID();
    const context = {
      artifactId: createArtifactId(),
      range: { end: 9, start: 2, unit: 'utf16-code-unit' as const },
      versionId: createArtifactVersionId(),
    };
    const payloads = [
      [
        RunAgentRequestSchema,
        {
          context,
          instruction: 'Review this range.',
          mode: 'review',
          projectId,
          protocolVersion: 1,
          requestId,
        },
      ],
      [
        RunAgentResultSchema,
        {
          ok: true,
          requestId,
          value: {
            assistantMessageId: createMessageId(),
            citations: [{ ...context, artifactTitle: 'Opening' }],
            conversationId: createConversationId(),
            kind: 'response',
            runId: createAgentRunId(),
            status: 'completed',
            text: 'A grounded response.',
          },
        },
      ],
      [CancelAgentRequestSchema, { projectId, protocolVersion: 1, requestId, targetRequestId }],
      [
        CancelAgentResultSchema,
        {
          ok: true,
          requestId,
          value: { status: 'cancel-requested', targetRequestId },
        },
      ],
    ] as const;

    for (const [schema, payload] of payloads) {
      expect(schema.parse(JSON.parse(JSON.stringify(payload)))).toEqual(payload);
    }
  });

  it('requires a saved non-empty selected range for revision requests', () => {
    const base = {
      context: {
        artifactId: createArtifactId(),
        range: { end: 9, start: 2, unit: 'utf16-code-unit' as const },
        versionId: createArtifactVersionId(),
      },
      instruction: 'Make this warning more immediate.',
      mode: 'revise' as const,
      projectId: createProjectId(),
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };
    expect(RunAgentRequestSchema.safeParse(base).success).toBe(true);
    expect(RunAgentRequestSchema.safeParse({ ...base, context: null }).success).toBe(false);
    expect(
      RunAgentRequestSchema.safeParse({
        ...base,
        context: { ...base.context, range: { ...base.context.range, end: 2 } },
      }).success,
    ).toBe(false);
  });

  it('rejects unknown authority fields, renderer text, and unbounded instructions', () => {
    const base = {
      context: null,
      instruction: 'Review this.',
      mode: 'review',
      projectId: createProjectId(),
      protocolVersion: 1,
      requestId: randomUUID(),
    };
    expect(RunAgentRequestSchema.safeParse({ ...base, model: 'hidden' }).success).toBe(false);
    expect(RunAgentRequestSchema.safeParse({ ...base, mode: 'rewrite' }).success).toBe(false);
    expect(
      RunAgentRequestSchema.safeParse({
        context: base.context,
        instruction: base.instruction,
        projectId: base.projectId,
        protocolVersion: base.protocolVersion,
        requestId: base.requestId,
      }).success,
    ).toBe(false);
    expect(
      RunAgentRequestSchema.safeParse({
        ...base,
        context: {
          artifactId: createArtifactId(),
          range: { end: 2, start: 0, text: 'no', unit: 'utf16-code-unit' },
          versionId: createArtifactVersionId(),
        },
      }).success,
    ).toBe(false);
    expect(
      RunAgentRequestSchema.safeParse({
        ...base,
        instruction: 'x'.repeat(MAX_COLLABORATION_INSTRUCTION_CHARACTERS + 1),
      }).success,
    ).toBe(false);
  });

  it('does not admit raw errors, paths, providers, or usage into failures', () => {
    const safeFailure = {
      error: {
        code: 'PROVIDER_UNAVAILABLE',
        recoveryAction: 'retry',
        requestId: randomUUID(),
      },
      ok: false,
    };
    expect(RunAgentResultSchema.safeParse(safeFailure).success).toBe(true);
    for (const extra of ['message', 'path', 'provider', 'usage']) {
      expect(
        RunAgentResultSchema.safeParse({
          ...safeFailure,
          error: { ...safeFailure.error, [extra]: 'secret' },
        }).success,
      ).toBe(false);
    }
  });

  it('accepts only strict bounded whole-proposal decisions', () => {
    const base = {
      projectId: createProjectId(),
      proposalId: createRevisionProposalId(),
      protocolVersion: 1,
      requestId: randomUUID(),
    };
    expect(DecideProposalRequestSchema.parse({ ...base, action: 'accept' })).toEqual({
      ...base,
      action: 'accept',
    });
    expect(
      DecideProposalRequestSchema.safeParse({ ...base, action: 'reject', reason: 'Too blunt.' })
        .success,
    ).toBe(true);
    expect(
      DecideProposalRequestSchema.safeParse({
        ...base,
        action: 'reject',
        reason: 'x'.repeat(MAX_PROPOSAL_REJECTION_REASON_CHARACTERS + 1),
      }).success,
    ).toBe(false);
    for (const authority of ['content', 'artifactId', 'baseVersionId', 'hunkIds']) {
      expect(
        DecideProposalRequestSchema.safeParse({
          ...base,
          action: 'accept',
          [authority]: 'renderer-controlled',
        }).success,
      ).toBe(false);
    }

    expect(
      DecideProposalResultSchema.safeParse({
        ok: true,
        requestId: base.requestId,
        value: {
          action: 'reject',
          outcome: 'applied',
          proposalId: base.proposalId,
          proposalStatus: 'rejected',
        },
      }).success,
    ).toBe(true);
  });
});
