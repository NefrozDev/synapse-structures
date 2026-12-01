import { createRng } from '../src/metrics';

/** Number of elements every benchmark works on. */
export const N = 100_000;

/** `count` reproducible integers in `[0, bound)`. The same seed always gives the same data. */
export function randomInts(
  count: number,
  bound = count * 10,
  seed = 42,
): number[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => Math.floor(rng() * bound));
}
