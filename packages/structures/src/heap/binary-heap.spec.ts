import fc from 'fast-check';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { Comparator } from '../core/compare';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe } from '../core/probe';
import { BinaryHeap } from './binary-heap';

function drain<T>(heap: BinaryHeap<T>): T[] {
  const out: T[] = [];
  while (!heap.isEmpty()) out.push(heap.pop() as T);
  return out;
}

describe('BinaryHeap', () => {
  it('property: pushing then popping until empty yields the array sorted ascending', () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), (values) => {
        const heap = new BinaryHeap<number>();
        for (const v of values) heap.push(v);
        expect(drain(heap)).toEqual([...values].sort((a, b) => a - b));
      }),
    );
  });

  it('property: from() heapify then pop yields sorted order', () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), (values) => {
        expect(drain(BinaryHeap.from(values))).toEqual(
          [...values].sort((a, b) => a - b),
        );
      }),
    );
  });

  it('acts as a max-heap with a reversed comparator', () => {
    const heap = BinaryHeap.from([3, 9, 1, 7], (a, b) => b - a);
    expect(heap.peek()).toBe(9);
    expect(drain(heap)).toEqual([9, 7, 3, 1]);
  });

  it('orders objects with a custom comparator', () => {
    const heap = new BinaryHeap<{ id: string; p: number }>((a, b) => a.p - b.p);
    heap.push({ id: 'c', p: 3 });
    heap.push({ id: 'a', p: 1 });
    heap.push({ id: 'b', p: 2 });
    expect(drain(heap).map((o) => o.id)).toEqual(['a', 'b', 'c']);
  });

  it('works with strings via the default comparator', () => {
    expect(drain(BinaryHeap.from(['pear', 'apple', 'fig']))).toEqual([
      'apple',
      'fig',
      'pear',
    ]);
  });

  it('pop and peek on empty return undefined without notifying', () => {
    const heap = new BinaryHeap<number>();
    const listener = vi.fn();
    heap.subscribe(listener);
    expect(heap.pop()).toBeUndefined();
    expect(heap.peek()).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('peek does not remove the element', () => {
    const heap = BinaryHeap.from([2, 1]);
    expect(heap.peek()).toBe(1);
    expect(heap.size).toBe(2);
  });

  it('notifies once per push and per successful pop', () => {
    const heap = new BinaryHeap<number>();
    const listener = vi.fn();
    heap.subscribe(listener);
    heap.push(1);
    heap.push(2);
    expect(listener).toHaveBeenCalledTimes(2);
    heap.pop();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('toSortedArray leaves size and contents unchanged and does not notify', () => {
    const heap = BinaryHeap.from([5, 3, 4, 1]);
    const listener = vi.fn();
    heap.subscribe(listener);
    expect(heap.toSortedArray()).toEqual([1, 3, 4, 5]);
    expect(heap.size).toBe(4);
    expect(listener).not.toHaveBeenCalled();
    expect(heap.peek()).toBe(1);
    expect(drain(heap)).toEqual([1, 3, 4, 5]);
  });

  it('toSortedArray on empty returns []', () => {
    expect(new BinaryHeap<number>().toSortedArray()).toEqual([]);
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const heap = BinaryHeap.from([1, 2]);
    const listener = vi.fn();
    heap.subscribe(listener);
    heap.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    heap.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(heap.isEmpty()).toBe(true);
    expect(heap.peek()).toBeUndefined();
  });

  it('iterates all elements (order unspecified)', () => {
    const heap = BinaryHeap.from([3, 1, 2]);
    expect([...heap].sort()).toEqual([1, 2, 3]);
    expect(heap.toArray().sort()).toEqual([1, 2, 3]);
  });

  it('throws ConcurrentModificationError when mutated during iteration', () => {
    const heap = BinaryHeap.from([1, 2, 3]);
    const it = heap[Symbol.iterator]();
    it.next();
    heap.push(0);
    expect(() => it.next()).toThrow(ConcurrentModificationError);
  });

  it('reports one compare per comparator call to an attached probe', () => {
    const heap = new BinaryHeap<number>();
    const count = vi.fn();
    attachProbe(heap, { count });
    heap.push(3); // no parent: 0 compares
    heap.push(1); // vs 3: 1 compare, swaps
    heap.push(2); // vs 1: 1 compare, stays
    expect(count).toHaveBeenCalledTimes(2);
    expect(count).toHaveBeenCalledWith('compare');
  });

  it('routes heapify comparisons in from() through the comparator', () => {
    const compare = vi.fn((a: number, b: number) => a - b);
    const heap = BinaryHeap.from([3, 2, 1], compare);
    expect(compare).toHaveBeenCalled();
    expect(heap.peek()).toBe(1);
  });

  describe('types', () => {
    type Item = { id: number };

    it('makes the comparator optional only for numbers and strings', () => {
      expectTypeOf(BinaryHeap<number>).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<number> | undefined]
      >();
      expectTypeOf(BinaryHeap<'a' | 'b'>).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<'a' | 'b'> | undefined]
      >();
      expectTypeOf(BinaryHeap<Item>).constructorParameters.toEqualTypeOf<
        [compare: Comparator<Item>]
      >();
      expectTypeOf(BinaryHeap.from([1])).toEqualTypeOf<BinaryHeap<number>>();
      expectTypeOf(BinaryHeap.from(['a'])).toEqualTypeOf<BinaryHeap<string>>();

      // @ts-expect-error objects have no natural order: a comparator is required
      expect(new BinaryHeap<Item>().size).toBe(0);
      // @ts-expect-error same for from()
      expect(BinaryHeap.from([{ id: 1 }]).size).toBe(1);
      // @ts-expect-error undefined has no natural order either
      expect(new BinaryHeap<number | undefined>().size).toBe(0);
    });

    it('infers the element type from the source before checking the comparator', () => {
      const heap = BinaryHeap.from(
        [{ id: 2 }, { id: 1 }],
        (a, b) => a.id - b.id,
      );
      expectTypeOf(heap).toEqualTypeOf<BinaryHeap<Item>>();
      expect(heap.peek()).toEqual({ id: 1 });
    });
  });
});
