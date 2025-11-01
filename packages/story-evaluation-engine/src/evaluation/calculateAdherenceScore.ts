import type { AdherenceBreakdown } from './types.js';
import {
  GENRE_WEIGHT,
  PLOT_POINT_WEIGHT,
  WORLD_SETTING_WEIGHT,
  SCORE_MISSING,
  SCORE_PARTIALLY,
  SCORE_WORKS_WELL,
} from './constants.js';

/**
 * Maps a pillar status to its numeric score value.
 */
const mapStatusToScore = (status: 'worksWell' | 'partially' | 'missing'): number => {
  switch (status) {
    case 'worksWell':
      return SCORE_WORKS_WELL;
    case 'partially':
      return SCORE_PARTIALLY;
    case 'missing':
      return SCORE_MISSING;
    default:
      return SCORE_MISSING;
  }
};

/**
 * Calculates the weighted adherence score from a breakdown.
 * Formula: (genre × 0.4) + (plotPoint × 0.35) + (worldSetting × 0.25) × 10
 *
 * @param breakdown - The three-pillar adherence breakdown
 * @returns A score from 0 to 10
 */
export const calculateAdherenceScore = (breakdown: AdherenceBreakdown): number => {
  const genreScore = mapStatusToScore(breakdown.genre.status);
  const plotPointScore = mapStatusToScore(breakdown.plotPoint.status);
  const worldSettingScore = mapStatusToScore(breakdown.worldSetting.status);

  const weightedSum =
    genreScore * GENRE_WEIGHT +
    plotPointScore * PLOT_POINT_WEIGHT +
    worldSettingScore * WORLD_SETTING_WEIGHT;

  // Scale to 0-10 range and round to 1 decimal place
  const scaledScore = weightedSum * 10;
  return Math.round(scaledScore * 10) / 10;
};

