import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { Stack } from './stack';

describe('Stack', () => {
  it('is LIFO', () => {
    const s = new Stack<number>();
    s.push(1);
    s.push(2);
    s.push(3);
    expect(s.peek()).toBe(3);
    expect(s.pop()).toBe(3);
    expect(s.pop()).toBe(2);
    expect(s.pop()).toBe(1);
    expect(s.size).toBe(0);
  });

  it('pop and peek on empty return undefined without notifying', () => {
    const s = new Stack<number>();
    const listener = vi.fn();
    s.subscribe(listener);
    expect(s.pop()).toBeUndefined();
    expect(s.peek()).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('notifies once per push and per successful pop', () => {
    const s = new Stack<number>();
    const listener = vi.fn();
    s.subscribe(listener);
    s.push(1);
    expect(listener).toHaveBeenCalledTimes(1);
    s.pop();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const s = Stack.from([1, 2]);
    const listener = vi.fn();
    s.subscribe(listener);
    s.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    s.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(s.isEmpty()).toBe(true);
  });

  it('iterates top to bottom; from() pushes in order', () => {
    const s = Stack.from([1, 2, 3]);
    expect(s.toArray()).toEqual([3, 2, 1]);
    expect(s.peek()).toBe(3);
  });

  it('handles 1000 pushes', () => {
    const s = new Stack<number>();
    for (let i = 0; i < 1000; i++) s.push(i);
    expect(s.size).toBe(1000);
    expect(s.pop()).toBe(999);
  });

  it('throws ConcurrentModificationError when pushed during iteration', () => {
    const s = Stack.from([1, 2, 3]);
    expect(() => {
      for (const v of s) s.push(v);
    }).toThrow(ConcurrentModificationError);
  });
});
