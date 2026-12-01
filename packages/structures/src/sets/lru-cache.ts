import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';

interface Entry<K, V> {
  key: K;
  value: V;
  prev: Entry<K, V> | undefined;
  next: Entry<K, V> | undefined;
}

export interface LRUCacheOptions<K, V> {
  /** Called with the evicted pair after the cache is already consistent. Not called by `delete` or `clear`. */
  onEvict?: (key: K, value: V) => void;
}

/**
 * Least-recently-used cache: a `Map` for O(1) lookup plus an intrusive doubly linked list
 * for O(1) recency updates. Iterates `[key, value]` from most to least recently used.
 *
 * `get` is the one read that notifies, because a hit reorders the cache. `peek` and `has` do not.
 * It has no comparator, traversal or reallocation, so it reports no probe events.
 */
export class LRUCache<K, V> extends Observable implements Collection<[K, V]> {
  readonly capacity: number;
  private readonly index = new Map<K, Entry<K, V>>();
  private readonly onEvict: ((key: K, value: V) => void) | undefined;
  private head: Entry<K, V> | undefined; // most recently used
  private tail: Entry<K, V> | undefined; // least recently used

  /** Throws `RangeError` unless `capacity` is a positive integer. */
  constructor(capacity: number, options: LRUCacheOptions<K, V> = {}) {
    super();
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(
        `Capacity must be a positive integer, got ${capacity}`,
      );
    }
    this.capacity = capacity;
    this.onEvict = options.onEvict;
  }

  static from<K, V>(
    capacity: number,
    entries: Iterable<readonly [K, V]>,
    options?: LRUCacheOptions<K, V>,
  ): LRUCache<K, V> {
    const cache = new LRUCache<K, V>(capacity, options);
    for (const [key, value] of entries) cache.set(key, value);
    return cache;
  }

  get size(): number {
    return this.index.size;
  }

  isEmpty(): boolean {
    return this.index.size === 0;
  }

  /** Returns the value and marks it most recently used (one notification). A miss is silent. */
  get(k: K): V | undefined {
    const entry = this.index.get(k);
    if (!entry) return undefined;
    this.moveToHead(entry);
    this.notify();
    return entry.value;
  }

  /** Reads without reordering or notifying. */
  peek(k: K): V | undefined {
    return this.index.get(k)?.value;
  }

  has(k: K): boolean {
    return this.index.has(k);
  }

  /**
   * Inserts or updates `k` as most recently used. Inserting a new key at capacity evicts the
   * least recently used entry. One notification per call. If `onEvict` throws, the cache is
   * already consistent and listeners have run; its error is rethrown afterwards (together with
   * any listener error, as an `AggregateError`).
   */
  set(k: K, v: V): void {
    const existing = this.index.get(k);
    if (existing) {
      existing.value = v;
      this.moveToHead(existing);
      this.notify();
      return;
    }
    let evicted: Entry<K, V> | undefined;
    if (this.index.size >= this.capacity) {
      evicted = this.tail as Entry<K, V>;
      this.unlink(evicted);
      this.index.delete(evicted.key);
    }
    const entry: Entry<K, V> = {
      key: k,
      value: v,
      prev: undefined,
      next: undefined,
    };
    this.index.set(k, entry);
    this.pushHead(entry);
    this.finish(evicted);
  }

  delete(k: K): boolean {
    const entry = this.index.get(k);
    if (!entry) return false;
    this.unlink(entry);
    this.index.delete(k);
    this.notify();
    return true;
  }

  /** Empties the cache without calling `onEvict`. */
  clear(): void {
    if (this.index.size === 0) return;
    this.index.clear();
    this.head = undefined;
    this.tail = undefined;
    this.notify();
  }

  toArray(): [K, V][] {
    return [...this];
  }

  [Symbol.iterator](): Iterator<[K, V]> {
    return this.guard(this.entries());
  }

  private *entries(): Generator<[K, V]> {
    for (let e = this.head; e; e = e.next) yield [e.key, e.value];
  }

  /** Runs the eviction callback, then notifies, so neither error can skip the other. */
  private finish(evicted: Entry<K, V> | undefined): void {
    const errors: unknown[] = [];
    if (evicted && this.onEvict) {
      try {
        this.onEvict(evicted.key, evicted.value);
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      this.notify();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1)
      throw new AggregateError(errors, 'onEvict and listeners threw');
  }

  private moveToHead(entry: Entry<K, V>): void {
    if (this.head === entry) return;
    this.unlink(entry);
    this.pushHead(entry);
  }

  private pushHead(entry: Entry<K, V>): void {
    entry.prev = undefined;
    entry.next = this.head;
    if (this.head) this.head.prev = entry;
    else this.tail = entry;
    this.head = entry;
  }

  private unlink(entry: Entry<K, V>): void {
    if (entry.prev) entry.prev.next = entry.next;
    else this.head = entry.next;
    if (entry.next) entry.next.prev = entry.prev;
    else this.tail = entry.prev;
    entry.prev = undefined;
    entry.next = undefined;
  }
}
