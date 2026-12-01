import type { Collection } from '../core/collection';
import { sameValueZero } from '../core/equality';
import { Observable } from '../core/observable';

/**
 * Disjoint-set forest with union by rank and path compression.
 *
 * Path compression rewrites internal parent pointers but never changes which keys are
 * connected, so `find` and `connected` never notify. Probe: `visit` is counted once per
 * parent pointer followed (also inside `union` and `connected`).
 */
export class UnionFind<K> extends Observable implements Collection<K> {
  // Insertion order of `parent` is the iteration order of the keys.
  private readonly parent = new Map<K, K>();
  private readonly rank = new Map<K, number>();
  private sets_ = 0;

  /** Builds a structure with one singleton set per key. No notification. */
  static from<K>(keys: Iterable<K>): UnionFind<K> {
    const uf = new UnionFind<K>();
    for (const key of keys) uf.add(key);
    return uf;
  }

  /** Number of keys. */
  get size(): number {
    return this.parent.size;
  }

  /** Number of disjoint sets. */
  get setCount(): number {
    return this.sets_;
  }

  /** Whether no key is stored. */
  isEmpty(): boolean {
    return this.parent.size === 0;
  }

  /** Adds `k` as a singleton set. Returns `false` (no notification) when already present. */
  add(k: K): boolean {
    if (!this.insert(k)) return false;
    this.notify();
    return true;
  }

  /** Representative of the set containing `k`, or `undefined` for an unknown key (never inserts). */
  find(k: K): K | undefined {
    return this.parent.has(k) ? this.root(k) : undefined;
  }

  /**
   * Merges the sets of `a` and `b`, adding missing keys first. Returns `true` if anything
   * changed (new keys and/or a merge), `false` when both were already connected. One notification.
   */
  union(a: K, b: K): boolean {
    // Both inserts must run, so no short-circuit.
    const addedA = this.insert(a);
    const added = this.insert(b) || addedA;
    const rootA = this.root(a);
    const rootB = this.root(b);
    if (sameValueZero(rootA, rootB)) {
      if (added) this.notify();
      return added;
    }
    this.link(rootA, rootB);
    this.notify();
    return true;
  }

  /**
   * Whether `a` and `b` are both known and in the same set. Amortized O(α(n)); never inserts and never notifies.
   */
  connected(a: K, b: K): boolean {
    return (
      this.parent.has(a) &&
      this.parent.has(b) &&
      sameValueZero(this.root(a), this.root(b))
    );
  }

  /** Removes every key. O(n). */
  clear(): void {
    if (this.parent.size === 0) return;
    this.parent.clear();
    this.rank.clear();
    this.sets_ = 0;
    this.notify();
  }

  /** Every key, in insertion order. O(n). */
  toArray(): K[] {
    return [...this];
  }

  /**
   * Iterates over the keys in insertion order. Throws {@link ConcurrentModificationError} if keys are added or sets merged meanwhile.
   */
  [Symbol.iterator](): Iterator<K> {
    return this.guard(this.parent.keys());
  }

  /** Yields each set as an array of its keys, in first-seen order of their representatives. */
  sets(): Generator<K[]> {
    return this.guard(this.groups());
  }

  private *groups(): Generator<K[]> {
    const byRoot = new Map<K, K[]>();
    for (const key of this.parent.keys()) {
      const root = this.root(key);
      const group = byRoot.get(root);
      if (group) group.push(key);
      else byRoot.set(root, [key]);
    }
    yield* byRoot.values();
  }

  /** Adds a singleton without notifying. Returns whether the key was new. */
  private insert(k: K): boolean {
    if (this.parent.has(k)) return false;
    this.parent.set(k, k);
    this.rank.set(k, 0);
    this.sets_++;
    return true;
  }

  /** Union by rank; on equal rank the first argument's root wins. */
  private link(rootA: K, rootB: K): void {
    const rankA = this.rank.get(rootA) as number;
    const rankB = this.rank.get(rootB) as number;
    if (rankA < rankB) {
      this.parent.set(rootA, rootB);
    } else {
      this.parent.set(rootB, rootA);
      if (rankA === rankB) this.rank.set(rootA, rankA + 1);
    }
    this.sets_--;
  }

  /** Iterative two-pass find: locate the root, then point every node on the path at it. */
  private root(k: K): K {
    let root = k;
    for (
      let next = this.parent.get(root) as K;
      !sameValueZero(next, root);
      next = this.parent.get(root) as K
    ) {
      this.probe?.count('visit');
      root = next;
    }
    let node = k;
    while (!sameValueZero(node, root)) {
      const next = this.parent.get(node) as K;
      this.parent.set(node, root);
      node = next;
    }
    return root;
  }
}
