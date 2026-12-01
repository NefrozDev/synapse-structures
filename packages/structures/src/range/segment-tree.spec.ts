import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { SegmentTree } from './segment-tree';

const sum = (a: number, b: number): number => a + b;

function naive(
  values: number[],
  start: number,
  end: number,
  f: (a: number, b: number) => number,
  id: number,
): number {
  return values.slice(start, end).reduce((acc, v) => f(acc, v), id);
}

describe('SegmentTree', () => {
  it('queries half-open ranges and reads values by index', () => {
    const t = new SegmentTree([5, 3, 8, 1, 9], sum, 0);
    expect(t.size).toBe(5);
    expect(t.query(0, 5)).toBe(26);
    expect(t.query(1, 4)).toBe(12);
    expect(t.get(2)).toBe(8);
    expect([...t]).toEqual([5, 3, 8, 1, 9]);
  });

  it('returns identity for an empty range and for an empty tree', () => {
    const t = new SegmentTree([1, 2, 3], sum, 0);
    expect(t.query(2, 2)).toBe(0);
    const empty = new SegmentTree<number>([], sum, 0);
    expect(empty.size).toBe(0);
    expect(empty.query(0, 0)).toBe(0);
    expect([...empty]).toEqual([]);
  });

  it('applies combine left to right for non-commutative operations', () => {
    const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const t = new SegmentTree(letters, (a, b) => a + b, '');
    for (let s = 0; s <= 7; s++) {
      for (let e = s; e <= 7; e++) {
        expect(t.query(s, e)).toBe(letters.slice(s, e).join(''));
      }
    }
    t.update(3, 'X');
    expect(t.query(1, 6)).toBe('bcXef');
  });

  it('throws RangeError on invalid indices and ranges', () => {
    const t = new SegmentTree([1, 2, 3], sum, 0);
    expect(() => t.query(2, 1)).toThrow(RangeError);
    expect(() => t.query(-1, 2)).toThrow(RangeError);
    expect(() => t.query(0, 4)).toThrow(RangeError);
    expect(() => t.query(0.5, 2)).toThrow(RangeError);
    expect(() => t.query(0, Number.NaN)).toThrow(RangeError);
    expect(() => t.update(3, 1)).toThrow(RangeError);
    expect(() => t.update(-1, 1)).toThrow(RangeError);
    expect(() => t.get(3)).toThrow(RangeError);
    expect(() => t.get(1.5)).toThrow(RangeError);
  });

  it('does not mutate or notify when validation fails', () => {
    const t = new SegmentTree([1, 2, 3], sum, 0);
    const listener = vi.fn();
    t.subscribe(listener);
    expect(() => t.update(9, 1)).toThrow(RangeError);
    expect(listener).not.toHaveBeenCalled();
    expect(t.query(0, 3)).toBe(6);
  });

  it('notifies once per update that changes a value and never otherwise', () => {
    const t = new SegmentTree([1, 2, 3], sum, 0);
    const listener = vi.fn();
    t.subscribe(listener);
    t.update(1, 10);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t.query(0, 3)).toBe(14);
    t.update(1, 10);
    expect(listener).toHaveBeenCalledTimes(1);
    t.query(0, 3);
    t.get(0);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('returns the identity reference itself for an empty range without combining', () => {
    const identity = { total: 0 };
    const combine = vi.fn((a: { total: number }, b: { total: number }) => ({
      total: a.total + b.total,
    }));
    const t = new SegmentTree([{ total: 1 }, { total: 2 }], combine, identity);
    combine.mockClear();
    expect(t.query(1, 1)).toBe(identity);
    expect(combine).not.toHaveBeenCalled();
  });

  it('uses Object.is semantics to decide whether update is a no-op', () => {
    const t = new SegmentTree([Number.NaN, 0], sum, 0);
    const listener = vi.fn();
    t.subscribe(listener);
    t.update(0, Number.NaN);
    expect(listener).not.toHaveBeenCalled();
    t.update(1, -0);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(Object.is(t.get(1), -0)).toBe(true);
  });

  it('does not alias the input array', () => {
    const input = [1, 2, 3];
    const t = new SegmentTree(input, sum, 0);
    input[0] = 100;
    expect(t.get(0)).toBe(1);
  });

  it('iteration throws ConcurrentModificationError after an update', () => {
    const t = new SegmentTree([1, 2, 3], sum, 0);
    const iterator = t[Symbol.iterator]();
    t.update(0, 9);
    expect(() => iterator.next()).toThrow(ConcurrentModificationError);
  });

  it('matches a naive reduction for sum and min under random updates', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1000, max: 1000 }), { maxLength: 40 }),
        fc.array(fc.tuple(fc.nat(), fc.integer({ min: -1000, max: 1000 })), {
          maxLength: 10,
        }),
        fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 10 }),
        (values, updates, ranges) => {
          const model = [...values];
          const sumTree = new SegmentTree(values, sum, 0);
          const minTree = new SegmentTree(values, Math.min, Infinity);
          if (model.length > 0) {
            for (const [i, v] of updates) {
              const idx = i % model.length;
              model[idx] = v;
              sumTree.update(idx, v);
              minTree.update(idx, v);
            }
          }
          for (const [a, b] of ranges) {
            const s = a % (model.length + 1);
            const e = b % (model.length + 1);
            const [lo, hi] = s <= e ? [s, e] : [e, s];
            expect(sumTree.query(lo, hi)).toBe(naive(model, lo, hi, sum, 0));
            expect(minTree.query(lo, hi)).toBe(
              naive(model, lo, hi, Math.min, Infinity),
            );
          }
          expect([...sumTree]).toEqual(model);
        },
      ),
    );
  });

  it('reports one visit per node touched', () => {
    const t = new SegmentTree([1, 2, 3, 4, 5, 6, 7, 8], sum, 0);
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(t, {
      count: (event, n = 1) => {
        counts[event] = (counts[event] ?? 0) + n;
      },
    });
    t.update(0, 10); // leaf + 3 ancestors
    expect(counts['visit']).toBe(4);
    counts['visit'] = 0;
    t.query(1, 7); // array nodes 9, 14, 5 and 6
    expect(counts['visit']).toBe(4);
  });
});
