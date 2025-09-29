import seedrandom from 'seedrandom';

export type Rng = () => number;

export function createRng(seed?: number): Rng {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const normalizedSeed = Math.floor(seed);
    const generator = seedrandom(String(normalizedSeed >>> 0));
    return () => generator.quick();
  }

  return Math.random;
}
