/**
 * Pillar weights for adherence score calculation.
 * Total must equal 1.0
 */
export const GENRE_WEIGHT = 0.4;
export const PLOT_POINT_WEIGHT = 0.35;
export const WORLD_SETTING_WEIGHT = 0.25;

/**
 * Score mappings for pillar statuses.
 */
export const SCORE_WORKS_WELL = 1.0;
export const SCORE_PARTIALLY = 0.6;
export const SCORE_MISSING = 0.2;

/**
 * Minimum draft length (in characters) required for evaluation.
 */
export const MIN_DRAFT_LENGTH = 50;

/**
 * Example next step bucket categories.
 * These are suggested category names that the AI model may use, but custom category names are also allowed.
 * The model chooses the bucket name that best fits each suggestion.
 */
export const NEXT_STEP_BUCKETS = [
  'refine the draft',
  'build characters',
  'world building',
  'build on plot',
  'define stakes & conflict',
  'outline the story',
  'write the story',
] as const;

export type NextStepBucket = (typeof NEXT_STEP_BUCKETS)[number];

