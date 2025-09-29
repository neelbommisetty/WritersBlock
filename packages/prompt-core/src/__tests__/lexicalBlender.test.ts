import { describe, expect, it } from 'vitest';

import { polishText } from '../lexicalBlender';
import { createRng } from '../random';

const DARK_SYNONYMS = [
  'dour',
  'glowering',
  'glum',
  'moody',
  'morose',
  'saturnine',
  'sour',
  'sullen',
  'obscure',
];

describe('polishText', () => {
  it('leverages lexical libraries to vary repeated descriptors', () => {
    const rng = createRng(7);
    const result = polishText('A dark path hides a dark secret.', rng, 'Shadow City');
    const repetitions = result.match(/\bdark\b/gi)?.length ?? 0;
    expect(repetitions).toBeLessThanOrEqual(1);
    const containsLibrarySynonym = DARK_SYNONYMS.some((option) =>
      result.toLowerCase().includes(option),
    );
    expect(containsLibrarySynonym).toBe(true);
  });

  it('remains deterministic when seeded', () => {
    const input = 'A dark path hides a dark secret.';
    const first = polishText(input, createRng(3));
    const second = polishText(input, createRng(3));
    const third = polishText(input, createRng(4));

    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });

  it('continues deduplicating after prior deletions shift term indexes', () => {
    const input = 'Blargh blargh dark dark shadows linger.';
    const result = polishText(input, createRng(9));
    const darkMentions = result.match(/\bdark\b/gi)?.length ?? 0;
    expect(darkMentions).toBeLessThanOrEqual(1);
  });
});
