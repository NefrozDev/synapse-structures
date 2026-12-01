import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { DoublyLinkedList } from './doubly-linked-list';

describe('DoublyLinkedList', () => {
  it('appends and prepends in order, both directions', () => {
    const l = new DoublyLinkedList<number>();
    l.append(2);
    l.append(3);
    l.prepend(1);
    expect(l.toArray()).toEqual([1, 2, 3]);
    expect([...l.reversed()]).toEqual([3, 2, 1]);
    expect(l.size).toBe(3);
  });

  it('insertAt handles start, middle (both halves) and end, keeping links valid', () => {
    const l = DoublyLinkedList.from([2, 5]);
    l.insertAt(0, 1);
    l.insertAt(2, 3);
    l.insertAt(3, 4);
    l.insertAt(5, 6);
    expect(l.toArray()).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...l.reversed()]).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it.each([-1, 4, 1.5])(
    'insertAt(%s) throws RangeError without notifying',
    (i) => {
      const l = DoublyLinkedList.from([1, 2, 3]);
      const listener = vi.fn();
      l.subscribe(listener);
      expect(() => l.insertAt(i, 9)).toThrow(RangeError);
      expect(listener).not.toHaveBeenCalled();
      expect(l.toArray()).toEqual([1, 2, 3]);
    },
  );

  it('removeAt works at head, middle, tail and keeps both directions consistent', () => {
    const l = DoublyLinkedList.from([1, 2, 3, 4, 5]);
    expect(l.removeAt(0)).toBe(1);
    expect(l.removeAt(3)).toBe(5);
    expect(l.removeAt(1)).toBe(3);
    expect(l.toArray()).toEqual([2, 4]);
    expect([...l.reversed()]).toEqual([4, 2]);
    l.removeAt(0);
    l.removeAt(0);
    expect(l.isEmpty()).toBe(true);
    expect([...l.reversed()]).toEqual([]);
    l.append(9);
    expect(l.toArray()).toEqual([9]);
  });

  it('removeAt out of range returns undefined without notifying', () => {
    const l = DoublyLinkedList.from([1]);
    const listener = vi.fn();
    l.subscribe(listener);
    expect(l.removeAt(1)).toBeUndefined();
    expect(l.removeAt(-1)).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('removeLast returns the tail, undefined when empty, and notifies once', () => {
    const l = DoublyLinkedList.from([1, 2]);
    const listener = vi.fn();
    l.subscribe(listener);
    expect(l.removeLast()).toBe(2);
    expect(l.removeLast()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(l.removeLast()).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(l.isEmpty()).toBe(true);
  });

  it('remove deletes the first match; absent value returns false without notifying', () => {
    const l = DoublyLinkedList.from([1, 2, 1]);
    const listener = vi.fn();
    l.subscribe(listener);
    expect(l.remove(1)).toBe(true);
    expect(l.toArray()).toEqual([2, 1]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(l.remove(9)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('indexOf and remove use SameValueZero', () => {
    const l = DoublyLinkedList.from([1, NaN, 0]);
    expect(l.indexOf(NaN)).toBe(1);
    expect(l.indexOf(-0)).toBe(2);
    expect(l.indexOf(7)).toBe(-1);
    expect(l.remove(NaN)).toBe(true);
    expect(l.toArray()).toEqual([1, 0]);
  });

  it('at reads from either end and returns undefined out of range', () => {
    const l = DoublyLinkedList.from([10, 20, 30, 40, 50]);
    expect([0, 1, 2, 3, 4].map((i) => l.at(i))).toEqual([10, 20, 30, 40, 50]);
    expect(l.at(5)).toBeUndefined();
    expect(l.at(-1)).toBeUndefined();
    expect(l.at(0.5)).toBeUndefined();
  });

  it('reverse on n items flips both directions and notifies once', () => {
    const l = DoublyLinkedList.from([1, 2, 3]);
    const listener = vi.fn();
    l.subscribe(listener);
    l.reverse();
    expect(l.toArray()).toEqual([3, 2, 1]);
    expect([...l.reversed()]).toEqual([1, 2, 3]);
    expect(listener).toHaveBeenCalledTimes(1);
    l.append(0);
    l.prepend(4);
    expect(l.toArray()).toEqual([4, 3, 2, 1, 0]);
  });

  it.each([[[]], [[1]]])('reverse of %j does not notify', (items) => {
    const l = DoublyLinkedList.from<number>(items);
    const listener = vi.fn();
    l.subscribe(listener);
    l.reverse();
    expect(l.toArray()).toEqual(items);
    expect(listener).not.toHaveBeenCalled();
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const l = DoublyLinkedList.from([1, 2]);
    const listener = vi.fn();
    l.subscribe(listener);
    l.clear();
    l.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(l.isEmpty()).toBe(true);
  });

  it('throws ConcurrentModificationError when mutated during forward or reverse iteration', () => {
    const l = DoublyLinkedList.from([1, 2, 3]);
    expect(() => {
      for (const v of l) l.append(v);
    }).toThrow(ConcurrentModificationError);
    expect(() => {
      for (const v of l.reversed()) l.prepend(v);
    }).toThrow(ConcurrentModificationError);
  });

  it('reports one visit per node walked, from the nearer end for at()', () => {
    const l = DoublyLinkedList.from([10, 20, 30, 40, 50]);
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(l, {
      count: (event, n = 1) => {
        counts[event] = (counts[event] ?? 0) + n;
      },
    });
    expect(l.indexOf(40)).toBe(3);
    expect(counts.visit).toBe(4);
    counts.visit = 0;
    l.at(4); // reached from the tail: one visit
    expect(counts.visit).toBe(1);
    counts.visit = 0;
    l.toArray();
    expect(counts.visit).toBe(0);
  });
});
