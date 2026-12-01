import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { FenwickTree } from './fenwick-tree';

describe('FenwickTree', () => {
  it('builds from a size (zeros) or from values', () => {
    const zeros = new FenwickTree(4);
    expect(zeros.size).toBe(4);
    expect([...zeros]).toEqual([0, 0, 0, 0]);
    const t = new FenwickTree([5, 3, 8, 1, 9]);
    expect(t.size).toBe(5);
    expect([...t]).toEqual([5, 3, 8, 1, 9]);
    expect(t.prefixSum(2)).toBe(16);
    expect(t.rangeSum(1, 4)).toBe(12);
    expect(t.rangeSum(2, 2)).toBe(0);
    expect(t.get(3)).toBe(1);
  });

  it('supports an empty tree', () => {
    const t = new FenwickTree(0);
    expect(t.size).toBe(0);
    expect(t.rangeSum(0, 0)).toBe(0);
    expect([...t]).toEqual([]);
  });

  it('add updates sums', () => {
    const t = new FenwickTree([1, 2, 3]);
    t.add(1, 5);
    expect(t.get(1)).toBe(7);
    expect(t.prefixSum(2)).toBe(11);
  });

  it('notifies once per add and not for a zero delta or reads', () => {
    const t = new FenwickTree(3);
    const listener = vi.fn();
    t.subscribe(listener);
    t.add(0, 1);
    expect(listener).toHaveBeenCalledTimes(1);
    t.add(0, 0);
    t.prefixSum(0);
    t.rangeSum(0, 3);
    t.get(0);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('throws RangeError on invalid arguments', () => {
    const t = new FenwickTree([1, 2, 3]);
    expect(() => t.add(-1, 1)).toThrow(RangeError);
    expect(() => t.add(3, 1)).toThrow(RangeError);
    expect(() => t.add(0.5, 1)).toThrow(RangeError);
    expect(() => t.prefixSum(3)).toThrow(RangeError);
    expect(() => t.prefixSum(-1)).toThrow(RangeError);
    expect(() => t.get(3)).toThrow(RangeError);
    expect(() => t.rangeSum(2, 1)).toThrow(RangeError);
    expect(() => t.rangeSum(-1, 1)).toThrow(RangeError);
    expect(() => t.rangeSum(0, 4)).toThrow(RangeError);
    expect(() => new FenwickTree(-1)).toThrow(RangeError);
    expect(() => new FenwickTree(1.5)).toThrow(RangeError);
    expect(() => new FenwickTree(Number.NaN)).toThrow(RangeError);
  });

  it('rejects non-finite deltas, values and indices', () => {
    const t = new FenwickTree([1, 2, 3]);
    const listener = vi.fn();
    t.subscribe(listener);
    expect(() => t.add(0, Number.NaN)).toThrow(RangeError);
    expect(() => t.add(0, Infinity)).toThrow(RangeError);
    expect(() => t.add(Infinity, 1)).toThrow(RangeError);
    expect(() => t.add(Number.NaN, 1)).toThrow(RangeError);
    expect(() => t.prefixSum(Infinity)).toThrow(RangeError);
    expect(() => t.prefixSum(Number.NaN)).toThrow(RangeError);
    expect(() => t.rangeSum(0, Infinity)).toThrow(RangeError);
    expect(() => new FenwickTree([1, Number.NaN])).toThrow(RangeError);
    expect(() => new FenwickTree([Infinity])).toThrow(RangeError);
    expect(() => new FenwickTree(Infinity)).toThrow(RangeError);
    expect(listener).not.toHaveBeenCalled();
    expect([...t]).toEqual([1, 2, 3]);
  });

  it('does not emit probe events during plain iteration', () => {
    const t = new FenwickTree([1, 2, 3, 4, 5]);
    const count = vi.fn();
    attachProbe(t, { count });
    expect([...t]).toEqual([1, 2, 3, 4, 5]);
    expect(count).not.toHaveBeenCalled();
  });

  it('does not notify or change state when add is rejected', () => {
    const t = new FenwickTree([1, 2, 3]);
    const listener = vi.fn();
    t.subscribe(listener);
    expect(() => t.add(3, 1)).toThrow(RangeError);
    expect(listener).not.toHaveBeenCalled();
    expect(t.rangeSum(0, 3)).toBe(6);
  });

  it('iteration throws ConcurrentModificationError after add', () => {
    const t = new FenwickTree([1, 2, 3]);
    const iterator = t[Symbol.iterator]();
    t.add(0, 1);
    expect(() => iterator.next()).toThrow(ConcurrentModificationError);
  });

  it('matches naive sums under random point updates', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1000, max: 1000 }), { maxLength: 40 }),
        fc.array(fc.tuple(fc.nat(), fc.integer({ min: -1000, max: 1000 })), {
          maxLength: 10,
        }),
        fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 10 }),
        (values, adds, ranges) => {
          const model = [...values];
          const t = new FenwickTree(values);
          if (model.length > 0) {
            for (const [i, d] of adds) {
              const idx = i % model.length;
              model[idx] = (model[idx] ?? 0) + d;
              t.add(idx, d);
            }
          }
          for (const [a, b] of ranges) {
            const s = a % (model.length + 1);
            const e = b % (model.length + 1);
            const [lo, hi] = s <= e ? [s, e] : [e, s];
            expect(t.rangeSum(lo, hi)).toBe(
              model.slice(lo, hi).reduce((x, y) => x + y, 0),
            );
          }
          for (let i = 0; i < model.length; i++) {
            expect(t.prefixSum(i)).toBe(
              model.slice(0, i + 1).reduce((x, y) => x + y, 0),
            );
          }
          expect([...t]).toEqual(model);
        },
      ),
    );
  });

  it('reports one visit per tree node touched', () => {
    const t = new FenwickTree(8);
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(t, {
      count: (event, n = 1) => {
        counts[event] = (counts[event] ?? 0) + n;
      },
    });
    t.add(0, 1); // 1-based nodes 1, 2, 4, 8
    expect(counts['visit']).toBe(4);
    counts['visit'] = 0;
    t.prefixSum(6); // nodes 7, 6, 4
    expect(counts['visit']).toBe(3);
  });
});
