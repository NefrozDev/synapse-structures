import { defaultCompare } from './compare';

describe('defaultCompare', () => {
  it('orders numbers', () => {
    expect(defaultCompare(1, 2)).toBeLessThan(0);
    expect(defaultCompare(2, 1)).toBeGreaterThan(0);
  });

  it('orders strings', () => {
    expect(defaultCompare('b', 'a')).toBeGreaterThan(0);
    expect(defaultCompare('a', 'b')).toBeLessThan(0);
  });

  it('returns 0 for equal values', () => {
    expect(defaultCompare(3, 3)).toBe(0);
    expect(defaultCompare('x', 'x')).toBe(0);
  });
});
