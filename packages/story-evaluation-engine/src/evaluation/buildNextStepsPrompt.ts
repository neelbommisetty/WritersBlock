import type { AdherenceBreakdown, AdherenceResult, DraftContent, EvaluationContext } from './types.js';
import { NEXT_STEP_BUCKETS } from './constants.js';

/**
 * Builds the AI prompt for generating next-step suggestions.
 *
 * @param draftContent - The draft content
 * @param context - Optional story spark context
 * @param adherenceResult - Optional adherence evaluation result
 * @returns Formatted instruction string for the AI model
 */
export const buildNextStepsPrompt = (
  draftContent: DraftContent,
  context?: EvaluationContext,
  adherenceResult?: AdherenceResult,
): string => {
  const bucketsList = NEXT_STEP_BUCKETS.map((bucket) => `- ${bucket}`).join('\n');

  let prompt = `You are a writing coach providing next-step suggestions for a story draft.

**Draft content:**
${draftContent.plainText}
`;

  if (context) {
    prompt += `
**Story spark context:**
- Genre: ${context.genre.name} - ${context.genre.description}
- Plot Point: ${context.plotPoint.plotPoint} - ${context.plotPoint.premise}
- World Setting: ${context.worldSetting.name} - ${context.worldSetting.description}
`;
  } else {
    prompt += `
**Note**: No specific story spark context is available. Provide general writing guidance.`;
  }

  if (adherenceResult) {
    const breakdown = adherenceResult.breakdown;
    prompt += `
**Adherence evaluation results:**
- Genre: ${breakdown.genre.status} - ${breakdown.genre.rationale}
- Plot Point: ${breakdown.plotPoint.status} - ${breakdown.plotPoint.rationale}
- World Setting: ${breakdown.worldSetting.status} - ${breakdown.worldSetting.rationale}
`;
  }

  prompt += `
Based on the draft${context ? ' and its alignment with the story spark' : ''}${
    adherenceResult ? ' and the adherence evaluation' : ''
  }, suggest 3-5 next steps to help the writer progress.

Available suggestion categories:
${bucketsList}

Return your suggestions as a JSON object with a "suggestions" array. Each suggestion should:
1. Use one of the predefined bucket categories above
2. Provide a specific, actionable tip (1-2 sentences)

Example format:
{
  "suggestions": [
    {
      "bucket": "refine the draft",
      "tip": "Specific actionable advice here..."
    },
    {
      "bucket": "build characters",
      "tip": "Specific actionable advice here..."
    }
  ]
}

Focus on suggestions that are:
- Actionable and specific
- Appropriate for the current draft stage
- ${context ? 'Aligned with the story spark context' : 'Generally helpful for story development'}
${adherenceResult ? '- Address areas identified in the adherence evaluation' : ''}

Provide variety across different buckets. Avoid generic advice.`;

  return prompt;
};

