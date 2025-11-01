/**
 * Quality score for adherence evaluation output.
 * Scores range from 0-1, where 1 indicates perfect quality.
 */
export interface AdherenceQualityScore {
  /** Overall quality score (weighted average of sub-scores) */
  readonly overall: number;

  /** Sub-scores for each quality dimension */
  readonly scores: {
    /** Rationale specificity - presence of evidence citations (0-1) */
    readonly rationaleSpecificity: number;
    /** Rationale depth - appropriate length and detail (0-1) */
    readonly rationaleDepth: number;
    /** Tip quality - actionable and specific when provided (0-1) */
    readonly tipQuality: number;
    /** Score calibration - does score align with breakdown? (0-1) */
    readonly scoreCalibration: number;
  };

  /** Feedback messages for each dimension */
  readonly feedback: {
    readonly rationaleSpecificity?: string;
    readonly rationaleDepth?: string;
    readonly tipQuality?: string;
    readonly scoreCalibration?: string;
  };
}

/**
 * Quality score for next steps evaluation output.
 * Scores range from 0-1, where 1 indicates perfect quality.
 */
export interface NextStepsQualityScore {
  /** Overall quality score (weighted average of sub-scores) */
  readonly overall: number;

  /** Sub-scores for each quality dimension */
  readonly scores: {
    /** Suggestion count - appropriate number of suggestions (0-1) */
    readonly suggestionCount: number;
    /** Tip specificity - actionable, concrete advice (0-1) */
    readonly tipSpecificity: number;
    /** Bucket diversity - variety across categories (0-1) */
    readonly bucketDiversity: number;
    /** Tip quality - substantive, not generic (0-1) */
    readonly tipQuality: number;
  };

  /** Feedback messages for each dimension */
  readonly feedback: {
    readonly suggestionCount?: string;
    readonly tipSpecificity?: string;
    readonly bucketDiversity?: string;
    readonly tipQuality?: string;
  };
}

/**
 * Quality report combining adherence and next steps quality scores.
 */
export interface QualityReport {
  readonly adherence?: AdherenceQualityScore;
  readonly nextSteps?: NextStepsQualityScore;
  readonly timestamp: number;
}

