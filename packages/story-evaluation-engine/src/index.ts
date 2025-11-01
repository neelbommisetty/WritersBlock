// Core evaluation functions
export { evaluateAdherence } from './evaluateAdherence.js';
export { evaluateNextSteps } from './evaluateNextSteps.js';

export type {
  EvaluateAdherenceInput,
  EvaluateAdherenceOptions,
} from './evaluateAdherence.js';

export type {
  EvaluateNextStepsInput,
  EvaluateNextStepsOptions,
} from './evaluateNextSteps.js';

// Types
export type {
  AdherenceBreakdown,
  AdherenceResult,
  DraftContent,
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

