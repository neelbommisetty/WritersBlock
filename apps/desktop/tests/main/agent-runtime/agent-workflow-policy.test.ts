import { describe, expect, it } from 'vitest';

import {
  ASK_AGENT_OUTPUT,
  AskAgentOutputSchema,
  ReviewAgentOutputSchema,
  RevisionAgentOutputSchema,
  agentWorkflowInstructions,
  agentWorkflowReference,
  formatAskAgentOutput,
  formatReviewAgentOutput,
  formatRevisionAgentOutput,
} from '../../../src/main/agent-runtime/agent-workflow-policy.js';

describe('fixed Ask and Review workflow policy', () => {
  it('formats grounded Ask classifications with an explicit uncertainty section', () => {
    expect(
      formatAskAgentOutput({
        answer: 'Ilya knows before the bell sounds.',
        confirmedFacts: ['Ilya names the compromised harbor.'],
        likelyInterpretations: ['He learned it off-page.'],
        question: null,
        status: 'answered',
        uncertainties: ['The source of his knowledge is not stated.'],
        uncertainty: null,
      }),
    ).toEqual({
      requiresGrounding: true,
      text: 'Answer\n\nIlya knows before the bell sounds.\n\nConfirmed facts\n\n- Ilya names the compromised harbor.\n\nLikely interpretations\n\n- He learned it off-page.\n\nUncertainty\n\n- The source of his knowledge is not stated.',
    });
  });

  it('allows only an explicit clarification result to complete without grounding', () => {
    expect(
      formatAskAgentOutput({
        answer: null,
        confirmedFacts: [],
        likelyInterpretations: [],
        question: 'Which chapter should I investigate?',
        status: 'needs-clarification',
        uncertainties: [],
        uncertainty: 'The requested scope is not identifiable.',
      }),
    ).toEqual({
      requiresGrounding: false,
      text: 'Clarification needed\n\nWhich chapter should I investigate?\n\nUncertainty\n\n- The requested scope is not identifiable.',
    });
  });

  it('keeps the provider-facing Ask response format rooted at one strict object', async () => {
    const responseFormat = await ASK_AGENT_OUTPUT.responseFormat;

    expect(responseFormat?.type).toBe('json');
    if (responseFormat?.type !== 'json') throw new Error('Expected JSON response format');

    expect(responseFormat.schema).toMatchObject({
      additionalProperties: false,
      required: [
        'answer',
        'confirmedFacts',
        'likelyInterpretations',
        'question',
        'status',
        'uncertainties',
        'uncertainty',
      ],
      type: 'object',
    });
    expect(responseFormat.schema).not.toHaveProperty('anyOf');
    expect(responseFormat.schema).not.toHaveProperty('oneOf');
    expect(
      AskAgentOutputSchema.safeParse({
        answer: null,
        confirmedFacts: ['Contradictory field'],
        likelyInterpretations: [],
        question: 'Which chapter?',
        status: 'needs-clarification',
        uncertainties: [],
        uncertainty: 'The scope is unclear.',
      }).success,
    ).toBe(false);
  });

  it('bounds Review to five consecutively prioritized findings and formats next actions', () => {
    const output = {
      findings: [
        {
          importance: 'high',
          nextAction: 'Move the threat cue before the explanation.',
          priority: 1,
          rationale: 'The explanation resolves tension before danger arrives.',
          title: 'Threat arrives late',
          uncertainty: null,
        },
      ],
      summary: 'The opening establishes place but delays pressure.',
    } as const;

    expect(ReviewAgentOutputSchema.parse(output)).toEqual(output);
    const formatted = formatReviewAgentOutput(output);
    expect(formatted.requiresGrounding).toBe(true);
    expect(formatted.text).toMatch(
      /Prioritized findings[\s\S]*1\. \[HIGH\] Threat arrives late[\s\S]*Next action: Move the threat cue/,
    );
    expect(
      ReviewAgentOutputSchema.safeParse({
        ...output,
        findings: [{ ...output.findings[0], priority: 2 }],
      }).success,
    ).toBe(false);
    expect(
      ReviewAgentOutputSchema.safeParse({
        ...output,
        findings: Array.from({ length: 6 }, (_, index) => ({
          ...output.findings[0],
          priority: index + 1,
        })),
      }).success,
    ).toBe(false);
  });

  it('keeps fixed durable refs and read-only instructions owned by main', () => {
    expect(agentWorkflowReference('ask')).toEqual({ key: 'ask', version: '1' });
    expect(agentWorkflowReference('review')).toEqual({ key: 'review', version: '1' });
    expect(agentWorkflowReference('revise')).toEqual({ key: 'revise', version: '1' });
    expect(agentWorkflowInstructions('ask')).toMatch(/read-only|Do not edit/iu);
    expect(agentWorkflowInstructions('review')).toMatch(/one to five|never rewrite/iu);
    expect(agentWorkflowInstructions('revise')).toMatch(/exactly one replacement|Never expand/iu);
  });

  it('bounds one structured revision to replacement prose and rationale', () => {
    const output = {
      rationale: 'The shorter warning creates immediate pressure.',
      replacementMarkdown: 'Run. The harbor is compromised.',
      uncertainty: null,
    };
    expect(RevisionAgentOutputSchema.parse(output)).toEqual(output);
    expect(formatRevisionAgentOutput(output)).toEqual({
      requiresGrounding: true,
      text: 'Revision proposal\n\nReplacement\n\nRun. The harbor is compromised.\n\nRationale\n\nThe shorter warning creates immediate pressure.\n\nUncertainty\n\nNone recorded.',
    });
    expect(
      RevisionAgentOutputSchema.safeParse({ ...output, targetRange: { end: 4, start: 0 } }).success,
    ).toBe(false);
  });
});
