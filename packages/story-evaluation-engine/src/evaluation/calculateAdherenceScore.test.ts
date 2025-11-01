import { describe, expect, it } from 'vitest';

import { calculateAdherenceScore } from './calculateAdherenceScore.js';
import type { AdherenceBreakdown } from './types.js';

describe('calculateAdherenceScore', () => {
  it('calculates perfect score when all pillars work well', () => {
    const breakdown: AdherenceBreakdown = {
      genre: { status: 'worksWell', rationale: 'Perfect genre match' },
      plotPoint: { status: 'worksWell', rationale: 'Perfect plot point match' },
      worldSetting: { status: 'worksWell', rationale: 'Perfect world setting match' },
    };

    const score = calculateAdherenceScore(breakdown);
    expect(score).toBe(10.0);
  });

  it('calculates minimum score when all pillars are missing', () => {
    const breakdown: AdherenceBreakdown = {
      genre: { status: 'missing', rationale: 'No genre match' },
      plotPoint: { status: 'missing', rationale: 'No plot point match' },
      worldSetting: { status: 'missing', rationale: 'No world setting match' },
    };

    const score = calculateAdherenceScore(breakdown);
    expect(score).toBe(2.0);
  });

  it('calculates score with mixed statuses', () => {
    const breakdown: AdherenceBreakdown = {
      genre: { status: 'worksWell', rationale: 'Good genre match' },
      plotPoint: { status: 'partially', rationale: 'Partial plot point match' },
      worldSetting: { status: 'missing', rationale: 'No world setting match' },
    };

    // (1.0 * 0.4) + (0.6 * 0.35) + (0.2 * 0.25) = 0.4 + 0.21 + 0.05 = 0.66
    // 0.66 * 10 = 6.6
    const score = calculateAdherenceScore(breakdown);
    expect(score).toBe(6.6);
  });

  it('calculates score with all partially statuses', () => {
    const breakdown: AdherenceBreakdown = {
      genre: { status: 'partially', rationale: 'Partial genre match' },
      plotPoint: { status: 'partially', rationale: 'Partial plot point match' },
      worldSetting: { status: 'partially', rationale: 'Partial world setting match' },
    };

    // (0.6 * 0.4) + (0.6 * 0.35) + (0.6 * 0.25) = 0.24 + 0.21 + 0.15 = 0.6
    // 0.6 * 10 = 6.0
    const score = calculateAdherenceScore(breakdown);
    expect(score).toBe(6.0);
  });

  it('handles breakdown with tips', () => {
    const breakdown: AdherenceBreakdown = {
      genre: { status: 'worksWell', rationale: 'Good genre match' },
      plotPoint: { status: 'partially', rationale: 'Partial plot point', tip: 'Add more conflict' },
      worldSetting: {
        status: 'missing',
        rationale: 'No world setting',
        tip: 'Describe the setting more',
      },
    };

    const score = calculateAdherenceScore(breakdown);
    expect(score).toBe(6.6);
  });
});

