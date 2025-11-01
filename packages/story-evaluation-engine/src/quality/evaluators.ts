import type {
  AdherenceBreakdown,
  AdherenceResult,
  EvaluationContext,
  NextStepSuggestion,
  NextStepsResult,
} from '../evaluation/types.js';
import { NEXT_STEP_BUCKETS } from '../evaluation/constants.js';
import type { AdherenceQualityScore, NextStepsQualityScore } from './types.js';

/**
 * Evaluates the quality of an adherence evaluation result.
 *
 * @param result - The adherence evaluation result
 * @param context - The evaluation context (for cross-validation)
 * @returns Quality score with sub-scores and feedback
 */
export const evaluateAdherenceQuality = (
  result: AdherenceResult,
  context: EvaluationContext,
): AdherenceQualityScore => {
  const breakdown = result.breakdown;
  const scores = {
    rationaleSpecificity: evaluateRationaleSpecificity(breakdown),
    rationaleDepth: evaluateRationaleDepth(breakdown),
    tipQuality: evaluateTipQuality(breakdown),
    scoreCalibration: evaluateScoreCalibration(result),
  };

  const feedback = {
    rationaleSpecificity: getRationaleSpecificityFeedback(breakdown, scores.rationaleSpecificity),
    rationaleDepth: getRationaleDepthFeedback(breakdown, scores.rationaleDepth),
    tipQuality: getTipQualityFeedback(breakdown, scores.tipQuality),
    scoreCalibration: getScoreCalibrationFeedback(result, scores.scoreCalibration),
  };

  // Weighted average: rationale (40%), tip (30%), calibration (30%)
  const overall =
    scores.rationaleSpecificity * 0.25 +
    scores.rationaleDepth * 0.25 +
    scores.tipQuality * 0.3 +
    scores.scoreCalibration * 0.2;

  return {
    overall,
    scores,
    feedback,
  };
};

/**
 * Evaluates the quality of a next steps evaluation result.
 *
 * @param result - The next steps evaluation result
 * @param draftLength - Length of the draft in characters
 * @returns Quality score with sub-scores and feedback
 */
export const evaluateNextStepsQuality = (
  result: NextStepsResult,
  draftLength: number,
): NextStepsQualityScore => {
  const suggestions = result.nextSteps;
  const scores = {
    suggestionCount: evaluateSuggestionCount(suggestions),
    tipSpecificity: evaluateTipSpecificity(suggestions),
    bucketDiversity: evaluateBucketDiversity(suggestions),
    tipQuality: evaluateTipQualityForNextSteps(suggestions),
  };

  const feedback = {
    suggestionCount: getSuggestionCountFeedback(suggestions, scores.suggestionCount),
    tipSpecificity: getTipSpecificityFeedback(suggestions, scores.tipSpecificity),
    bucketDiversity: getBucketDiversityFeedback(suggestions, scores.bucketDiversity),
    tipQuality: getTipQualityFeedbackForNextSteps(suggestions, scores.tipQuality),
  };

  // Weighted average with equal importance
  const overall =
    scores.suggestionCount * 0.25 +
    scores.tipSpecificity * 0.3 +
    scores.bucketDiversity * 0.2 +
    scores.tipQuality * 0.25;

  return {
    overall,
    scores,
    feedback,
  };
};

// Helper functions for adherence quality evaluation

function evaluateRationaleSpecificity(breakdown: AdherenceBreakdown): number {
  const pillars = [breakdown.genre, breakdown.plotPoint, breakdown.worldSetting];
  let totalScore = 0;

  for (const pillar of pillars) {
    const rationale = pillar.rationale.toLowerCase();
    // Check for evidence indicators: specific quotes, actions, descriptions
    const hasEvidence =
      rationale.includes('"') ||
      rationale.includes("'") ||
      rationale.includes('specifically') ||
      rationale.includes('example') ||
      rationale.includes('detail') ||
      rationale.length > 100; // Longer rationales tend to be more specific

    totalScore += hasEvidence ? 1 : 0.5;
  }

  return totalScore / pillars.length;
}

function evaluateRationaleDepth(breakdown: AdherenceBreakdown): number {
  const pillars = [breakdown.genre, breakdown.plotPoint, breakdown.worldSetting];
  let totalScore = 0;

  for (const pillar of pillars) {
    const rationaleLength = pillar.rationale.length;
    // Ideal: 100-300 characters (2-3 sentences)
    let score = 0;
    if (rationaleLength >= 100 && rationaleLength <= 300) {
      score = 1;
    } else if (rationaleLength >= 50 && rationaleLength < 100) {
      score = 0.7; // Too short
    } else if (rationaleLength > 300 && rationaleLength <= 500) {
      score = 0.9; // Slightly long but acceptable
    } else if (rationaleLength > 500) {
      score = 0.6; // Too verbose
    } else {
      score = 0.3; // Too short
    }
    totalScore += score;
  }

  return totalScore / pillars.length;
}

function evaluateTipQuality(breakdown: AdherenceBreakdown): number {
  const pillars = [breakdown.genre, breakdown.plotPoint, breakdown.worldSetting];
  let totalScore = 0;
  let scoredCount = 0;

  for (const pillar of pillars) {
    if (pillar.tip) {
      const tip = pillar.tip.toLowerCase();
      // Check for actionable language
      const isActionable =
        tip.includes('add') ||
        tip.includes('include') ||
        tip.includes('emphasize') ||
        tip.includes('develop') ||
        tip.includes('strengthen') ||
        tip.includes('consider') ||
        tip.includes('try') ||
        tip.includes('focus');

      // Check for specificity (not generic)
      const isSpecific = tip.length > 30 && !tip.includes('improve') || tip.includes('make better');

      const score = (isActionable ? 0.6 : 0.3) + (isSpecific ? 0.4 : 0.1);
      totalScore += Math.min(score, 1);
      scoredCount++;
    } else {
      // No tip provided - only penalize if status is not "worksWell"
      if (pillar.status !== 'worksWell') {
        totalScore += 0.3; // Missing tip when needed
        scoredCount++;
      }
    }
  }

  return scoredCount > 0 ? totalScore / scoredCount : 1; // Perfect if no tips needed
}

function evaluateScoreCalibration(result: AdherenceResult): number {
  const breakdown = result.breakdown;
  const score = result.promptAdherenceScore;

  // Calculate expected score based on breakdown
  const statusScores: Record<string, number> = {
    worksWell: 1.0,
    partially: 0.6,
    missing: 0.2,
  };

  // Using the same weights as in calculateAdherenceScore
  const expectedScore =
    statusScores[breakdown.genre.status] * 0.4 +
    statusScores[breakdown.plotPoint.status] * 0.35 +
    statusScores[breakdown.worldSetting.status] * 0.25;

  const expectedScoreScaled = expectedScore * 10;
  const difference = Math.abs(score - expectedScoreScaled);

  // Perfect match = 1.0, within 0.5 = 0.9, within 1.0 = 0.7, etc.
  if (difference < 0.1) return 1.0;
  if (difference < 0.5) return 0.9;
  if (difference < 1.0) return 0.7;
  if (difference < 2.0) return 0.5;
  return 0.3;
}

// Helper functions for next steps quality evaluation

function evaluateSuggestionCount(suggestions: readonly NextStepSuggestion[]): number {
  const count = suggestions.length;
  // Target is up to 3 suggestions (most immediate first)
  if (count === 3) return 1.0; // Perfect
  if (count === 2) return 0.9; // Good
  if (count === 1) return 0.7; // Acceptable but could have more
  if (count > 3) return 0.5; // Too many (shouldn't happen due to schema validation)
  return 0.2; // Invalid (shouldn't happen due to validation)
}

function evaluateTipSpecificity(suggestions: readonly NextStepSuggestion[]): number {
  if (suggestions.length === 0) return 0;

  let totalScore = 0;
  for (const suggestion of suggestions) {
    const tip = suggestion.tip.toLowerCase();
    const length = suggestion.tip.length;

    // Check for actionable verbs
    const hasActionableVerb =
      tip.includes('add') ||
      tip.includes('include') ||
      tip.includes('write') ||
      tip.includes('develop') ||
      tip.includes('create') ||
      tip.includes('build') ||
      tip.includes('expand') ||
      tip.includes('focus') ||
      tip.includes('emphasize');

    // Check for concrete details (not vague)
    const hasConcreteDetails =
      tip.includes('specific') ||
      tip.includes('character') ||
      tip.includes('scene') ||
      tip.includes('dialogue') ||
      tip.includes('setting') ||
      length > 50;

    // Avoid generic phrases
    const isGeneric =
      tip.includes('make it better') ||
      tip.includes('improve') ||
      tip.includes('enhance') ||
      (tip.length < 30 && !hasActionableVerb);

    let score = 0.3; // Base score
    if (hasActionableVerb) score += 0.3;
    if (hasConcreteDetails) score += 0.3;
    if (!isGeneric) score += 0.1;

    totalScore += Math.min(score, 1);
  }

  return totalScore / suggestions.length;
}

function evaluateBucketDiversity(suggestions: readonly NextStepSuggestion[]): number {
  if (suggestions.length === 0) return 0;

  const uniqueBuckets = new Set(suggestions.map((s) => s.bucket));
  const diversityRatio = uniqueBuckets.size / suggestions.length;

  // Perfect if all suggestions are in different buckets
  if (diversityRatio === 1) return 1.0;

  // Good if at least 60% are unique
  if (diversityRatio >= 0.6) return 0.8;

  // Acceptable if at least 40% are unique
  if (diversityRatio >= 0.4) return 0.6;

  // Poor diversity
  return 0.3;
}

function evaluateTipQualityForNextSteps(suggestions: readonly NextStepSuggestion[]): number {
  if (suggestions.length === 0) return 0;

  let totalScore = 0;
  for (const suggestion of suggestions) {
    const tip = suggestion.tip;
    const length = tip.length;

    // Comprehensive tips should be substantive (no specific length limits, but should have detail)
    let lengthScore = 0;
    if (length >= 100) {
      lengthScore = 1.0; // Comprehensive tips are encouraged
    } else if (length >= 50 && length < 100) {
      lengthScore = 0.8; // Good but could be more detailed
    } else if (length >= 30 && length < 50) {
      lengthScore = 0.6; // Acceptable but brief
    } else {
      lengthScore = 0.4; // Too brief for comprehensive guidance
    }

    // Check for substance (not just generic advice)
    const isSubstantive =
      length >= 50 &&
      !tip.toLowerCase().includes('make it better') &&
      !tip.toLowerCase().includes('improve your writing');

    const substanceScore = isSubstantive ? 1.0 : 0.6;

    totalScore += (lengthScore * 0.5 + substanceScore * 0.5);
  }

  return totalScore / suggestions.length;
}

// Feedback generation functions

function getRationaleSpecificityFeedback(
  breakdown: AdherenceBreakdown,
  score: number,
): string | undefined {
  if (score >= 0.8) return undefined;
  return 'Some rationales lack specific evidence or examples from the draft.';
}

function getRationaleDepthFeedback(
  breakdown: AdherenceBreakdown,
  score: number,
): string | undefined {
  if (score >= 0.8) return undefined;
  const pillars = [breakdown.genre, breakdown.plotPoint, breakdown.worldSetting];
  const shortPillars = pillars.filter((p) => p.rationale.length < 100);
  if (shortPillars.length > 0) {
    return `Some rationales are too brief (target: 2-3 sentences, ~100-300 chars).`;
  }
  return undefined;
}

function getTipQualityFeedback(breakdown: AdherenceBreakdown, score: number): string | undefined {
  if (score >= 0.8) return undefined;
  const pillars = [breakdown.genre, breakdown.plotPoint, breakdown.worldSetting];
  const missingTips = pillars.filter(
    (p) => p.status !== 'worksWell' && !p.tip,
  );
  if (missingTips.length > 0) {
    return `Missing actionable tips for pillars that need improvement.`;
  }
  return 'Some tips could be more specific or actionable.';
}

function getScoreCalibrationFeedback(result: AdherenceResult, score: number): string | undefined {
  if (score >= 0.9) return undefined;
  const difference = Math.abs(
    result.promptAdherenceScore -
      ((result.breakdown.genre.status === 'worksWell' ? 1 : result.breakdown.genre.status === 'partially' ? 0.6 : 0.2) * 0.4 +
        (result.breakdown.plotPoint.status === 'worksWell' ? 1 : result.breakdown.plotPoint.status === 'partially' ? 0.6 : 0.2) * 0.35 +
        (result.breakdown.worldSetting.status === 'worksWell' ? 1 : result.breakdown.worldSetting.status === 'partially' ? 0.6 : 0.2) * 0.25) * 10,
  );
  if (difference > 1.0) {
    return `Score calibration mismatch: score doesn't align with breakdown statuses.`;
  }
  return undefined;
}

function getSuggestionCountFeedback(
  suggestions: readonly NextStepSuggestion[],
  score: number,
): string | undefined {
  if (score >= 0.8) return undefined;
  const count = suggestions.length;
  if (count < 3) return `Too few suggestions (${count}). Target: up to 3 suggestions ordered by priority.`;
  if (count > 3) return `Too many suggestions (${count}). Target: up to 3 suggestions.`;
  return undefined;
}

function getTipSpecificityFeedback(
  suggestions: readonly NextStepSuggestion[],
  score: number,
): string | undefined {
  if (score >= 0.8) return undefined;
  return 'Some tips lack concrete, actionable advice. Include specific writing actions.';
}

function getBucketDiversityFeedback(
  suggestions: readonly NextStepSuggestion[],
  score: number,
): string | undefined {
  if (score >= 0.8) return undefined;
  const uniqueBuckets = new Set(suggestions.map((s) => s.bucket));
  if (uniqueBuckets.size === 1) {
    return `All suggestions are in the same category. Consider diversifying across different writing aspects.`;
  }
  return 'Suggestion categories lack diversity. Vary across different writing aspects.';
}

function getTipQualityFeedbackForNextSteps(
  suggestions: readonly NextStepSuggestion[],
  score: number,
): string | undefined {
  if (score >= 0.8) return undefined;
  const shortTips = suggestions.filter((s) => s.tip.length < 50);
  if (shortTips.length > 0) {
    return 'Some tips are too brief. Provide comprehensive yet concise guidance with detailed, actionable advice.';
  }
  return 'Some tips could be more comprehensive and substantive.';
}

