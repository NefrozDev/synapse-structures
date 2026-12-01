/**
 * Creates a seeded pseudo-random generator (mulberry32) that returns values in `[0, 1)`.
 *
 * The same seed always yields the same sequence, which makes workloads reproducible. The seed is
 * coerced to an unsigned 32-bit integer (`seed >>> 0`). Not suitable for cryptography.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    // Kept in uint32 range so long sequences never lose precision, unlike the `a += …` reference.
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
