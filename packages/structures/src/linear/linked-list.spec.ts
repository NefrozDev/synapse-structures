import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { LinkedList } from './linked-list';

describe('LinkedList', () => {
  it('appends and prepends in order', () => {
    const l = new LinkedList<number>();
    l.append(2);
    l.append(3);
    l.prepend(1);
    expect(l.toArray()).toEqual([1, 2, 3]);
    expect(l.size).toBe(3);
    expect(l.isEmpty()).toBe(false);
  });

  it('insertAt handles start, middle and end', () => {
    const l = LinkedList.from([2, 4]);
    l.insertAt(0, 1);
    l.insertAt(2, 3);
    l.insertAt(4, 5);
    expect(l.toArray()).toEqual([1, 2, 3, 4, 5]);
    l.append(6); // tail pointer must still be valid after an end insert
    expect(l.toArray()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('insertAt into an empty list works', () => {
    const l = new LinkedList<number>();
    l.insertAt(0, 1);
    expect(l.toArray()).toEqual([1]);
  });

  it.each([-1, 4, 1.5, NaN])(
    'insertAt(%s) throws RangeError, without notifying or changing state',
    (i) => {
      const l = LinkedList.from([1, 2, 3]);
      const listener = vi.fn();
      l.subscribe(listener);
      expect(() => l.insertAt(i, 9)).toThrow(RangeError);
      expect(listener).not.toHaveBeenCalled();
      expect(l.toArray()).toEqual([1, 2, 3]);
    },
  );

  it('removeAt removes head, middle and tail and returns the value', () => {
    const l = LinkedList.from([1, 2, 3, 4]);
    expect(l.removeAt(0)).toBe(1);
    expect(l.removeAt(1)).toBe(3);
    expect(l.removeAt(1)).toBe(4);
    expect(l.toArray()).toEqual([2]);
    l.append(5); // tail updated after removing the last node
    expect(l.toArray()).toEqual([2, 5]);
    expect(l.removeAt(0)).toBe(2);
    expect(l.removeAt(0)).toBe(5);
    expect(l.isEmpty()).toBe(true);
    l.append(7);
    expect(l.toArray()).toEqual([7]);
  });

  it('removeAt out of range returns undefined and does not notify', () => {
    const l = LinkedList.from([1]);
    const listener = vi.fn();
    l.subscribe(listener);
    expect(l.removeAt(1)).toBeUndefined();
    expect(l.removeAt(-1)).toBeUndefined();
    expect(l.removeAt(0.5)).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('remove deletes the first match only', () => {
    const l = LinkedList.from([1, 2, 1, 3]);
    expect(l.remove(1)).toBe(true);
    expect(l.toArray()).toEqual([2, 1, 3]);
  });

  it('remove updates head and tail', () => {
    const l = LinkedList.from([1, 2, 3]);
    expect(l.remove(3)).toBe(true);
    l.append(4);
    expect(l.remove(1)).toBe(true);
    expect(l.toArray()).toEqual([2, 4]);
  });

  it('remove of an absent value returns false without notifying', () => {
    const l = LinkedList.from([1, 2]);
    const listener = vi.fn();
    l.subscribe(listener);
    expect(l.remove(9)).toBe(false);
    expect(new LinkedList<number>().remove(1)).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('indexOf and remove use SameValueZero', () => {
    const l = LinkedList.from([1, NaN, 0]);
    expect(l.indexOf(NaN)).toBe(1);
    expect(l.indexOf(-0)).toBe(2);
    expect(l.indexOf(5)).toBe(-1);
    expect(l.remove(NaN)).toBe(true);
    expect(l.toArray()).toEqual([1, 0]);
  });

  it('at returns undefined out of range', () => {
    const l = LinkedList.from([10, 20, 30]);
    expect(l.at(0)).toBe(10);
    expect(l.at(2)).toBe(30);
    expect(l.at(3)).toBeUndefined();
    expect(l.at(-1)).toBeUndefined();
    expect(l.at(0.5)).toBeUndefined();
  });

  it('reverse handles n items and keeps head/tail consistent', () => {
    const l = LinkedList.from([1, 2, 3]);
    const listener = vi.fn();
    l.subscribe(listener);
    l.reverse();
    expect(l.toArray()).toEqual([3, 2, 1]);
    expect(listener).toHaveBeenCalledTimes(1);
    l.append(0);
    expect(l.toArray()).toEqual([3, 2, 1, 0]);
  });

  it.each([[[]], [[1]]])('reverse of %j does not notify', (items) => {
    const l = LinkedList.from<number>(items);
    const listener = vi.fn();
    l.subscribe(listener);
    l.reverse();
    expect(l.toArray()).toEqual(items);
    expect(listener).not.toHaveBeenCalled();
  });

  it('notifies once per change and never on reads', () => {
    const l = new LinkedList<number>();
    const listener = vi.fn();
    l.subscribe(listener);
    l.append(1);
    l.prepend(0);
    l.insertAt(1, 5);
    l.removeAt(1);
    l.remove(0);
    expect(listener).toHaveBeenCalledTimes(5);
    l.at(0);
    l.indexOf(1);
    l.toArray();
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const l = LinkedList.from([1, 2]);
    const listener = vi.fn();
    l.subscribe(listener);
    l.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(l.isEmpty()).toBe(true);
    l.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    l.append(1);
    expect(l.toArray()).toEqual([1]);
  });

  it('throws ConcurrentModificationError when mutated during iteration', () => {
    const l = LinkedList.from([1, 2, 3]);
    expect(() => {
      for (const v of l) l.append(v);
    }).toThrow(ConcurrentModificationError);
  });

  it('reports one visit per node walked by indexOf', () => {
    const l = LinkedList.from([10, 20, 30, 40, 50]);
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(l, {
      count: (event, n = 1) => {
        counts[event] = (counts[event] ?? 0) + n;
      },
    });
    expect(l.indexOf(40)).toBe(3);
    expect(counts.visit).toBe(4);
    counts.visit = 0;
    l.toArray();
    expect(counts.visit).toBe(0);
    l.at(2);
    expect(counts.visit).toBe(3);
  });
});
