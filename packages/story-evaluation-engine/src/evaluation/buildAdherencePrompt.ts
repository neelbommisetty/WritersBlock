import type { DraftContent, EvaluationContext } from './types.js';

/**
 * Builds the AI prompt for evaluating adherence to story spark context.
 *
 * @param context - Story spark context (genre, plot point, world setting)
 * @param draftContent - The draft content to evaluate
 * @returns Formatted instruction string for the AI model
 */
export const buildAdherencePrompt = (
  context: EvaluationContext,
  draftContent: DraftContent,
): string => {
  const genreDescription = `${context.genre.name}: ${context.genre.description}`;
  const plotPointDescription = `${context.plotPoint.plotPoint} - ${context.plotPoint.premise}${
    context.plotPoint.conflict ? ` Conflict: ${context.plotPoint.conflict}` : ''
  }`;
  const worldSettingDescription = `${context.worldSetting.name}: ${context.worldSetting.description}${
    context.worldSetting.worldTime ? ` (${context.worldSetting.worldTime})` : ''
  }`;

  return `You are evaluating a story draft for adherence to a story spark. The story spark consists of three components:

1. **Genre**: ${genreDescription}

2. **Plot Point**: ${plotPointDescription}

3. **World Setting**: ${worldSettingDescription}

**Draft to evaluate:**
${draftContent.plainText}

Evaluate the draft against each of the three components above. For each component, determine if it:
- **worksWell**: The draft successfully incorporates this element in a meaningful way
- **partially**: The draft includes this element but could be strengthened or made more explicit
- **missing**: The draft lacks clear evidence of this element

For each pillar, provide:
1. A status: one of "worksWell", "partially", or "missing"
2. A rationale: A brief explanation (2-3 sentences) of why this status was assigned, citing specific evidence from the draft
3. An optional tip: If the status is "partially" or "missing", provide one actionable suggestion for improvement

Return your evaluation as a JSON object with this exact structure:
{
  "genre": {
    "status": "worksWell" | "partially" | "missing",
    "rationale": "Your explanation here...",
    "tip": "Optional improvement tip if status is not worksWell"
  },
  "plotPoint": {
    "status": "worksWell" | "partially" | "missing",
    "rationale": "Your explanation here...",
    "tip": "Optional improvement tip if status is not worksWell"
  },
  "worldSetting": {
    "status": "worksWell" | "partially" | "missing",
    "rationale": "Your explanation here...",
    "tip": "Optional improvement tip if status is not worksWell"
  }
}

Be specific and constructive in your feedback. Focus on how the draft aligns with each component of the story spark.`;
};

