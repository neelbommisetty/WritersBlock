import { describe, expect, it } from 'vitest';

import { createRng } from '../random';

const SAMPLE_SIZE = 5;

describe('createRng', () => {
  it('returns Math.random when no seed is provided', () => {
    expect(createRng()).toBe(Math.random);
  });

  it('produces deterministic sequences for the same seed', () => {
    const first = createRng(123);
    const second = createRng(123);

    const firstSamples = Array.from({ length: SAMPLE_SIZE }, () => first());
    const secondSamples = Array.from({ length: SAMPLE_SIZE }, () => second());

    expect(firstSamples).toEqual(secondSamples);
  });

  it('produces different sequences for different seeds', () => {
    const first = createRng(123);
    const second = createRng(456);

    const firstSamples = Array.from({ length: SAMPLE_SIZE }, () => first());
    const secondSamples = Array.from({ length: SAMPLE_SIZE }, () => second());

    expect(firstSamples).not.toEqual(secondSamples);
  });

  it('floors fractional seeds before seeding the generator', () => {
    const whole = createRng(100);
    const fractional = createRng(100.9);

    const wholeSamples = Array.from({ length: SAMPLE_SIZE }, () => whole());
    const fractionalSamples = Array.from({ length: SAMPLE_SIZE }, () => fractional());

    expect(fractionalSamples).toEqual(wholeSamples);
  });

  it('treats negative seeds using their unsigned 32-bit representation', () => {
    const negative = createRng(-1);
    const unsigned = createRng(0xffffffff);

    const negativeSamples = Array.from({ length: SAMPLE_SIZE }, () => negative());
    const unsignedSamples = Array.from({ length: SAMPLE_SIZE }, () => unsigned());

    expect(negativeSamples).toEqual(unsignedSamples);
  });
});
