import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { LRUCache } from './lru-cache';

describe('LRUCache', () => {
  it.each([0, 1.5, -1, NaN, Infinity])(
    'new LRUCache(%s) throws RangeError',
    (c) => {
      expect(() => new LRUCache<string, number>(c)).toThrow(RangeError);
    },
  );

  it('stores values and exposes capacity, size and has', () => {
    const c = new LRUCache<string, number>(3);
    c.set('a', 1);
    c.set('b', 2);
    expect(c.capacity).toBe(3);
    expect(c.size).toBe(2);
    expect(c.has('a')).toBe(true);
    expect(c.has('z')).toBe(false);
    expect(c.isEmpty()).toBe(false);
  });

  it('evicts the least recently used entry at capacity 2', () => {
    const c = new LRUCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.set('c', 3);
    expect(c.has('a')).toBe(false);
    expect(c.toArray()).toEqual([
      ['c', 3],
      ['b', 2],
    ]);
  });

  it('get promotes the entry so another one is evicted', () => {
    const c = new LRUCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    expect(c.get('a')).toBe(1);
    c.set('c', 3);
    expect(c.has('b')).toBe(false);
    expect(c.toArray()).toEqual([
      ['c', 3],
      ['a', 1],
    ]);
  });

  it('onEvict is called once with the evicted pair, and the set notifies once', () => {
    const onEvict = vi.fn();
    const c = new LRUCache<string, number>(2, { onEvict });
    const listener = vi.fn();
    c.set('a', 1);
    c.set('b', 2);
    expect(onEvict).not.toHaveBeenCalled();
    c.subscribe(listener);
    c.set('c', 3);
    expect(onEvict).toHaveBeenCalledTimes(1);
    expect(onEvict).toHaveBeenCalledWith('a', 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('onEvict sees a consistent cache (eviction already applied)', () => {
    const seen: number[] = [];
    const c: LRUCache<string, number> = new LRUCache<string, number>(1, {
      onEvict: () => seen.push(c.size),
    });
    c.set('a', 1);
    c.set('b', 2);
    expect(seen).toEqual([1]);
  });

  it('if onEvict throws, the mutation is complete, listeners ran, and the error propagates', () => {
    const boom = new Error('boom');
    const c = new LRUCache<string, number>(1, {
      onEvict: () => {
        throw boom;
      },
    });
    const listener = vi.fn();
    c.set('a', 1);
    c.subscribe(listener);
    expect(() => c.set('b', 2)).toThrow(boom);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(c.toArray()).toEqual([['b', 2]]);
  });

  it('if both onEvict and a listener throw, an AggregateError carries both', () => {
    const e1 = new Error('evict');
    const e2 = new Error('listener');
    const c = new LRUCache<string, number>(1, {
      onEvict: () => {
        throw e1;
      },
    });
    c.set('a', 1);
    c.subscribe(() => {
      throw e2;
    });
    let caught: unknown;
    try {
      c.set('b', 2);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toEqual([e1, e2]);
  });

  it('flattens onEvict and several listener errors into one AggregateError', () => {
    const evict = new Error('evict');
    const l1 = new Error('listener 1');
    const l2 = new Error('listener 2');
    const c = new LRUCache<string, number>(1, {
      onEvict: () => {
        throw evict;
      },
    });
    c.set('a', 1);
    c.subscribe(() => {
      throw l1;
    });
    c.subscribe(() => {
      throw l2;
    });
    let caught: unknown;
    try {
      c.set('b', 2);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toEqual([evict, l1, l2]);
    expect(c.toArray()).toEqual([['b', 2]]);
  });

  it('keeps an AggregateError thrown by a listener itself as one item', () => {
    const own = new AggregateError([new Error('inner')], 'listener own');
    const evict = new Error('evict');
    const c = new LRUCache<string, number>(1, {
      onEvict: () => {
        throw evict;
      },
    });
    c.set('a', 1);
    c.subscribe(() => {
      throw own;
    });
    let caught: unknown;
    try {
      c.set('b', 2);
    } catch (e) {
      caught = e;
    }
    expect((caught as AggregateError).errors).toEqual([evict, own]);
  });

  it('a listener error alone propagates and the set is still applied', () => {
    const c = new LRUCache<string, number>(2);
    const boom = new Error('listener');
    c.subscribe(() => {
      throw boom;
    });
    expect(() => c.set('a', 1)).toThrow(boom);
    expect(c.peek('a')).toBe(1);
  });

  it('a get miss returns undefined and does not notify; a reordering hit notifies once', () => {
    const c = new LRUCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    const listener = vi.fn();
    c.subscribe(listener);
    expect(c.get('zz')).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
    expect(c.get('a')).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('get on the entry that is already most recent changes nothing: no notification', () => {
    const c = LRUCache.from<string, number>(2, [
      ['a', 1],
      ['b', 2],
    ]);
    const listener = vi.fn();
    c.subscribe(listener);
    const live = c[Symbol.iterator]();
    expect(c.get('b')).toBe(2);
    expect(listener).not.toHaveBeenCalled();
    // Not a mutation, so a live iterator stays valid.
    expect(live.next().value).toEqual(['b', 2]);
    expect(c.toArray()).toEqual([
      ['b', 2],
      ['a', 1],
    ]);
    expect(c.get('a')).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('get promotes from the tail and from the middle, keeping links valid', () => {
    const c = new LRUCache<number, number>(3);
    c.set(1, 1);
    c.set(2, 2);
    c.set(3, 3); // order: 3,2,1
    c.get(1); // tail -> head: 1,3,2
    expect(c.toArray().map(([k]) => k)).toEqual([1, 3, 2]);
    c.get(3); // middle -> head: 3,1,2
    expect(c.toArray().map(([k]) => k)).toEqual([3, 1, 2]);
    c.set(4, 4); // evicts 2
    expect(c.toArray().map(([k]) => k)).toEqual([4, 3, 1]);
  });

  it('peek never notifies nor reorders', () => {
    const c = new LRUCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    const listener = vi.fn();
    c.subscribe(listener);
    expect(c.peek('a')).toBe(1);
    expect(c.peek('zz')).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
    c.set('c', 3);
    expect(c.has('a')).toBe(false); // a was still the LRU
  });

  it('set on an existing key updates, moves to MRU, notifies once and does not evict', () => {
    const onEvict = vi.fn();
    const c = new LRUCache<string, number>(2, { onEvict });
    c.set('a', 1);
    c.set('b', 2);
    const listener = vi.fn();
    c.subscribe(listener);
    c.set('a', 10);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onEvict).not.toHaveBeenCalled();
    expect(c.size).toBe(2);
    expect(c.toArray()).toEqual([
      ['a', 10],
      ['b', 2],
    ]);
  });

  it('set of the most recent key with the same value (Object.is) is a silent no-op', () => {
    const onEvict = vi.fn();
    const c = new LRUCache<string, number>(2, { onEvict });
    c.set('a', 1);
    c.set('b', NaN);
    const listener = vi.fn();
    c.subscribe(listener);
    const live = c[Symbol.iterator]();
    c.set('b', NaN);
    expect(listener).not.toHaveBeenCalled();
    expect(onEvict).not.toHaveBeenCalled();
    expect(live.next().value).toEqual(['b', NaN]);
    expect(c.toArray()).toEqual([
      ['b', NaN],
      ['a', 1],
    ]);
  });

  it('set of the most recent key notifies once when the value changes, even 0 to -0', () => {
    const c = new LRUCache<string, number>(2);
    c.set('a', 0);
    const listener = vi.fn();
    c.subscribe(listener);
    c.set('a', -0);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(Object.is(c.peek('a'), -0)).toBe(true);
    c.set('a', 5);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(c.peek('a')).toBe(5);
  });

  it('set of an older key with the same value still notifies once, because it reorders', () => {
    const c = new LRUCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    const listener = vi.fn();
    c.subscribe(listener);
    c.set('a', 1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(c.toArray()).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('delete removes an existing key (head, middle, tail) and notifies; absent returns false silently', () => {
    const c = new LRUCache<number, number>(5);
    for (let i = 1; i <= 5; i++) c.set(i, i); // 5,4,3,2,1
    const listener = vi.fn();
    c.subscribe(listener);
    expect(c.delete(5)).toBe(true);
    expect(c.delete(1)).toBe(true);
    expect(c.delete(3)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(c.toArray()).toEqual([
      [4, 4],
      [2, 2],
    ]);
    expect(c.delete(99)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);
    c.delete(4);
    c.delete(2);
    expect(c.isEmpty()).toBe(true);
    c.set(7, 7);
    expect(c.toArray()).toEqual([[7, 7]]);
  });

  it('clear notifies when non-empty, does not call onEvict, and is silent when empty', () => {
    const onEvict = vi.fn();
    const c = new LRUCache<string, number>(2, { onEvict });
    c.set('a', 1);
    const listener = vi.fn();
    c.subscribe(listener);
    c.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onEvict).not.toHaveBeenCalled();
    expect(c.size).toBe(0);
    c.clear();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('capacity 1 replaces the single entry', () => {
    const c = new LRUCache<string, number>(1);
    c.set('a', 1);
    c.set('b', 2);
    expect(c.toArray()).toEqual([['b', 2]]);
  });

  it('a get hit on an undefined value still notifies (hit is not confused with a miss)', () => {
    const c = new LRUCache<string, number | undefined>(2);
    c.set('a', undefined);
    c.set('b', 2); // so that the hit on 'a' reorders
    const listener = vi.fn();
    c.subscribe(listener);
    expect(c.get('a')).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(c.toArray().map(([k]) => k)).toEqual(['a', 'b']);
  });

  it('iteration throws ConcurrentModificationError after a change, including a get hit', () => {
    const c = LRUCache.from<string, number>(3, [
      ['a', 1],
      ['b', 2],
    ]);
    const it1 = c[Symbol.iterator]();
    c.get('a');
    expect(() => it1.next()).toThrow(ConcurrentModificationError);
  });

  it('from() fills the cache in order, evicting beyond capacity', () => {
    const c = LRUCache.from<number, number>(2, [
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    expect(c.toArray()).toEqual([
      [3, 3],
      [2, 2],
    ]);
  });

  it('uses SameValueZero keys', () => {
    const c = new LRUCache<number, string>(2);
    c.set(NaN, 'x');
    c.set(NaN, 'y');
    expect(c.size).toBe(1);
    expect(c.peek(NaN)).toBe('y');
  });

  it('emits no probe events (no comparator, traversal or resize)', () => {
    const c = new LRUCache<string, number>(2);
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(c, {
      count: (e, n = 1) => {
        counts[e] = (counts[e] ?? 0) + n;
      },
    });
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    c.delete('a');
    expect(counts).toEqual({});
  });
});
