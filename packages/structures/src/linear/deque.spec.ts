import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { Deque } from './deque';

describe('Deque', () => {
  it('supports both ends', () => {
    const d = new Deque<number>();
    d.pushBack(2);
    d.pushBack(3);
    d.pushFront(1);
    expect(d.toArray()).toEqual([1, 2, 3]);
    expect(d.peekFront()).toBe(1);
    expect(d.peekBack()).toBe(3);
    expect(d.popFront()).toBe(1);
    expect(d.popBack()).toBe(3);
    expect(d.size).toBe(1);
  });

  it('returns undefined on empty reads and does not notify', () => {
    const d = new Deque<number>();
    const listener = vi.fn();
    d.subscribe(listener);
    expect(d.popFront()).toBeUndefined();
    expect(d.popBack()).toBeUndefined();
    expect(d.peekFront()).toBeUndefined();
    expect(d.peekBack()).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('notifies exactly once per push and pop', () => {
    const d = new Deque<number>();
    const listener = vi.fn();
    d.subscribe(listener);
    d.pushBack(1);
    d.pushFront(0);
    expect(listener).toHaveBeenCalledTimes(2);
    d.popFront();
    d.popBack();
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const d = Deque.from([1, 2]);
    const listener = vi.fn();
    d.subscribe(listener);
    d.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(d.isEmpty()).toBe(true);
    expect(d.toArray()).toEqual([]);
    d.clear();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps order across growth and wrap-around', () => {
    const d = new Deque<number>();
    const expected: number[] = [];
    for (let i = 0; i < 1000; i++) {
      d.pushBack(i);
      expected.push(i);
      if (i % 3 === 0) {
        expect(d.popFront()).toBe(expected.shift());
      }
    }
    for (let i = 0; i < 50; i++) {
      d.pushFront(-i);
      expected.unshift(-i);
    }
    expect(d.size).toBe(expected.length);
    expect(d.toArray()).toEqual(expected);
  });

  it('at() indexes from the front and returns undefined out of range', () => {
    const d = Deque.from([10, 20, 30]);
    d.popFront();
    d.pushBack(40);
    expect(d.at(0)).toBe(20);
    expect(d.at(2)).toBe(40);
    expect(d.at(3)).toBeUndefined();
    expect(d.at(-1)).toBeUndefined();
    expect(d.at(0.5)).toBeUndefined();
  });

  it('from() preserves order', () => {
    const d = Deque.from([1, 2, 3]);
    expect(d.toArray()).toEqual([1, 2, 3]);
    expect([...d]).toEqual([1, 2, 3]);
  });

  it('throws ConcurrentModificationError when pushed during iteration', () => {
    const d = Deque.from([1, 2, 3]);
    expect(() => {
      for (const v of d) d.pushBack(v);
    }).toThrow(ConcurrentModificationError);
  });

  it('reports one resize per doubling to the probe', () => {
    const d = new Deque<number>();
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(d, {
      count: (event, n = 1) => {
        counts[event] = (counts[event] ?? 0) + n;
      },
    });
    // Initial capacity is 8: 8 -> 16 -> 32 when pushing 17 items.
    for (let i = 0; i < 8; i++) d.pushBack(i);
    expect(counts.resize).toBeUndefined();
    for (let i = 8; i < 17; i++) d.pushBack(i);
    expect(counts.resize).toBe(2);
  });
});
