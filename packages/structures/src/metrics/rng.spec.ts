import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

function take(rng: () => number, n: number): number[] {
  return Array.from({ length: n }, () => rng());
}

describe('createRng', () => {
  it('matches the reference mulberry32 sequence for seed 42', () => {
    expect(take(createRng(42), 3)).toEqual([
      0.6011037519201636, 0.44829055899754167, 0.8524657934904099,
    ]);
  });

  it('is deterministic: the same seed yields the same sequence', () => {
    expect(take(createRng(42), 100)).toEqual(take(createRng(42), 100));
  });

  it('gives different sequences for different seeds', () => {
    expect(take(createRng(1), 10)).not.toEqual(take(createRng(2), 10));
  });

  it('keeps every value in [0, 1)', () => {
    for (const value of take(createRng(42), 10_000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('coerces the seed to an unsigned 32-bit integer', () => {
    expect(take(createRng(42 + 2 ** 32), 5)).toEqual(take(createRng(42), 5));
    expect(take(createRng(-1), 5)).toEqual(take(createRng(0xffffffff), 5));
    expect(take(createRng(42.9), 5)).toEqual(take(createRng(42), 5));
    expect(take(createRng(Number.NaN), 5)).toEqual(take(createRng(0), 5));
  });

  it('gives independent generators: advancing one does not affect another', () => {
    const a = createRng(7);
    const b = createRng(7);
    a();
    a();
    expect(b()).toBe(createRng(7)());
  });
});
