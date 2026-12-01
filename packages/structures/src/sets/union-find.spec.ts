import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { UnionFind } from './union-find';

describe('UnionFind', () => {
  it('add inserts a key once and notifies only when it is new', () => {
    const uf = new UnionFind<string>();
    const listener = vi.fn();
    uf.subscribe(listener);
    expect(uf.add('a')).toBe(true);
    expect(uf.add('a')).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(uf.size).toBe(1);
    expect(uf.setCount).toBe(1);
  });

  it('find returns the key itself for a singleton and undefined for an unknown key without inserting', () => {
    const uf = UnionFind.from([1, 2]);
    expect(uf.find(1)).toBe(1);
    expect(uf.find(99)).toBeUndefined();
    expect(uf.size).toBe(2);
  });

  it('union merges sets, tracks setCount and connected', () => {
    const uf = UnionFind.from([1, 2, 3, 4]);
    expect(uf.setCount).toBe(4);
    expect(uf.union(1, 2)).toBe(true);
    expect(uf.union(3, 4)).toBe(true);
    expect(uf.setCount).toBe(2);
    expect(uf.connected(1, 2)).toBe(true);
    expect(uf.connected(1, 3)).toBe(false);
    expect(uf.union(2, 3)).toBe(true);
    expect(uf.setCount).toBe(1);
    expect(uf.connected(1, 4)).toBe(true);
  });

  it('union of already-connected keys returns false without notifying', () => {
    const uf = UnionFind.from([1, 2]);
    uf.union(1, 2);
    const listener = vi.fn();
    uf.subscribe(listener);
    expect(uf.union(2, 1)).toBe(false);
    expect(uf.union(1, 1)).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('union adds missing keys and notifies once for the whole call', () => {
    const uf = new UnionFind<number>();
    const listener = vi.fn();
    uf.subscribe(listener);
    expect(uf.union(1, 2)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(uf.size).toBe(2);
    expect(uf.setCount).toBe(1);
  });

  it('union(a, a) on an unknown key adds it, notifies once and reports a change', () => {
    const uf = new UnionFind<number>();
    const listener = vi.fn();
    uf.subscribe(listener);
    expect(uf.union(5, 5)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(uf.setCount).toBe(1);
  });

  it('union with one new key links it to the existing set', () => {
    const uf = UnionFind.from([1]);
    const listener = vi.fn();
    uf.subscribe(listener);
    expect(uf.union(1, 2)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(uf.connected(1, 2)).toBe(true);
  });

  it('connected is false when a key is unknown and never inserts or notifies', () => {
    const uf = UnionFind.from([1]);
    const listener = vi.fn();
    uf.subscribe(listener);
    expect(uf.connected(1, 2)).toBe(false);
    expect(uf.connected(3, 4)).toBe(false);
    expect(uf.size).toBe(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('find and connected never notify, even when they compress paths', () => {
    const uf = UnionFind.from([1, 2, 3, 4]);
    uf.union(1, 2);
    uf.union(3, 4);
    uf.union(1, 3);
    const listener = vi.fn();
    uf.subscribe(listener);
    uf.find(4);
    uf.connected(2, 4);
    expect(listener).not.toHaveBeenCalled();
  });

  it('sets() partitions all keys', () => {
    const uf = UnionFind.from([1, 2, 3, 4, 5]);
    uf.union(1, 3);
    uf.union(3, 5);
    uf.union(2, 4);
    const groups = [...uf.sets()].map((g) => [...g].sort());
    expect(groups.sort()).toEqual([
      [1, 3, 5],
      [2, 4],
    ]);
    expect(groups.flat()).toHaveLength(uf.size);
  });

  it('uses SameValueZero keys: NaN is one key, +0 and -0 are the same key', () => {
    const uf = new UnionFind<number>();
    uf.add(NaN);
    expect(uf.add(NaN)).toBe(false);
    uf.add(0);
    expect(uf.add(-0)).toBe(false);
    expect(uf.size).toBe(2);
  });

  it('unions and finds NaN keys without looping (SameValueZero roots)', () => {
    const uf = UnionFind.from([NaN, 1]);
    expect(uf.union(1, NaN)).toBe(true);
    expect(uf.union(NaN, 1)).toBe(false);
    expect(uf.connected(NaN, 1)).toBe(true);
    expect(uf.find(NaN)).toBe(1);
    expect(uf.setCount).toBe(1);
  });

  it('treats structurally equal objects as distinct keys', () => {
    const uf = new UnionFind<object>();
    expect(uf.add({})).toBe(true);
    expect(uf.add({})).toBe(true);
    expect(uf.setCount).toBe(2);
  });

  it('is a Collection: iterates keys in insertion order, isEmpty, toArray and clear', () => {
    const uf = UnionFind.from(['c', 'a', 'b']);
    uf.union('a', 'c');
    expect([...uf]).toEqual(['c', 'a', 'b']);
    expect(uf.toArray()).toEqual(['c', 'a', 'b']);
    expect(uf.isEmpty()).toBe(false);
    const listener = vi.fn();
    uf.subscribe(listener);
    uf.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(uf.isEmpty()).toBe(true);
    expect(uf.setCount).toBe(0);
    expect(uf.find('a')).toBeUndefined();
    uf.clear();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('handles a long chain without recursion', () => {
    const uf = new UnionFind<number>();
    const n = 100_000;
    for (let i = 1; i < n; i++) uf.union(i - 1, i);
    expect(uf.setCount).toBe(1);
    expect(uf.connected(0, n - 1)).toBe(true);
  });

  it('iteration and sets() throw ConcurrentModificationError after a change', () => {
    const uf = UnionFind.from([1, 2, 3]);
    const it1 = uf[Symbol.iterator]();
    const it2 = uf.sets();
    uf.add(4);
    expect(() => it1.next()).toThrow(ConcurrentModificationError);
    expect(() => it2.next()).toThrow(ConcurrentModificationError);
  });

  it('path compression during sets() or find() does not invalidate a live iterator', () => {
    const uf = UnionFind.from([1, 2, 3, 4]);
    uf.union(1, 2);
    uf.union(3, 4);
    uf.union(1, 3);
    const gen = uf.sets();
    uf.find(4);
    expect([...gen]).toHaveLength(1);
  });

  it('probe: counts one visit per parent pointer followed, and compression shortens later finds', () => {
    const uf = UnionFind.from(['a', 'b', 'c', 'd']);
    // Equal ranks: the first argument's root wins, so d -> c -> a (depth 2) with no compression yet.
    uf.union('a', 'b');
    uf.union('c', 'd');
    uf.union('a', 'c');
    const counts: Partial<Record<ProbeEvent, number>> = {};
    attachProbe(uf, {
      count: (e, n = 1) => {
        counts[e] = (counts[e] ?? 0) + n;
      },
    });
    expect(uf.find('d')).toBe('a');
    expect(counts).toEqual({ visit: 2 });
    expect(uf.find('d')).toBe('a');
    expect(counts).toEqual({ visit: 3 });
  });
});
