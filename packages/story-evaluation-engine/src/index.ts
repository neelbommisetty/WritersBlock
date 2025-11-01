// Core evaluation functions
export { storyDraftAdherence } from './storyDraftAdherence.js';
export { storyDraftNextSteps } from './storyDraftNextSteps.js';

export type { StoryDraftAdherenceInput } from './storyDraftAdherence.js';
export type { StoryDraftNextStepsInput } from './storyDraftNextSteps.js';

// Types
export type {
  AdherenceBreakdown,
  AdherenceResult,
  DraftContent,
  EvaluateAdherenceOptions,
  EvaluateNextStepsOptions,
  EvaluationContext,
  EvaluationMetadata,
  NextStepSuggestion,
  NextStepsResult,
  PillarBreakdown,
  PillarStatus,
} from './evaluation/types.js';

export {
  AdherenceBreakdownSchema,
  NextStepSuggestionSchema,
  PillarBreakdownSchema,
  PillarStatusSchema,
} from './evaluation/types.js';

// Constants
export {
  GENRE_WEIGHT,
  MIN_DRAFT_LENGTH,
  NEXT_STEP_BUCKETS,
  PLOT_POINT_WEIGHT,
  SCORE_MISSING,
  SCORE_PARTIALLY,
  SCORE_WORKS_WELL,
  WORLD_SETTING_WEIGHT,
  type NextStepBucket,
} from './evaluation/constants.js';

// Utility functions (exported for testing/debugging)
export { buildAdherencePrompt } from './evaluation/buildAdherencePrompt.js';
export { buildNextStepsPrompt } from './evaluation/buildNextStepsPrompt.js';
export { calculateAdherenceScore } from './evaluation/calculateAdherenceScore.js';

// Quality evaluation (exported for development/debugging)
export { evaluateAdherenceQuality, evaluateNextStepsQuality } from './quality/evaluators.js';

export type {
  AdherenceQualityScore,
  NextStepsQualityScore,
  QualityReport,
} from './quality/types.js';
