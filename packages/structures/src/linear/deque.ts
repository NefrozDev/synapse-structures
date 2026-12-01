import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';

const INITIAL_CAPACITY = 8;

/** Double-ended queue backed by a ring buffer that doubles when full. */
export class Deque<T> extends Observable implements Collection<T> {
  private buffer: (T | undefined)[] = new Array<T | undefined>(
    INITIAL_CAPACITY,
  );
  private head = 0;
  private count = 0;

  /** Builds a deque by pushing `source` at the back, in order. No notification. */
  static from<T>(source: Iterable<T>): Deque<T> {
    const deque = new Deque<T>();
    for (const value of source) deque.pushBack(value);
    return deque;
  }

  /** Number of elements. */
  get size(): number {
    return this.count;
  }

  /** Whether the deque is empty. */
  isEmpty(): boolean {
    return this.count === 0;
  }

  /** Adds `value` at the back. O(1) amortized. */
  pushBack(value: T): void {
    this.growIfFull();
    this.buffer[this.index(this.count)] = value;
    this.count++;
    this.notify();
  }

  /** Adds `value` at the front. O(1) amortized. */
  pushFront(value: T): void {
    this.growIfFull();
    this.head = (this.head - 1 + this.buffer.length) % this.buffer.length;
    this.buffer[this.head] = value;
    this.count++;
    this.notify();
  }

  /** Removes and returns the front element, or `undefined` (without notifying) when empty. O(1). */
  popFront(): T | undefined {
    if (this.count === 0) return undefined;
    const value = this.buffer[this.head];
    this.buffer[this.head] = undefined; // release the reference for GC
    this.head = (this.head + 1) % this.buffer.length;
    this.count--;
    this.notify();
    return value;
  }

  /** Removes and returns the back element, or `undefined` (without notifying) when empty. O(1). */
  popBack(): T | undefined {
    if (this.count === 0) return undefined;
    const last = this.index(this.count - 1);
    const value = this.buffer[last];
    this.buffer[last] = undefined;
    this.count--;
    this.notify();
    return value;
  }

  /** Returns the front element without removing it, or `undefined` when empty. O(1). */
  peekFront(): T | undefined {
    return this.at(0);
  }

  /** Returns the back element without removing it, or `undefined` when empty. O(1). */
  peekBack(): T | undefined {
    return this.at(this.count - 1);
  }

  /** Element at `i` counted from the front, or `undefined` when out of range. */
  at(i: number): T | undefined {
    if (!Number.isInteger(i) || i < 0 || i >= this.count) return undefined;
    return this.buffer[this.index(i)];
  }

  /** Removes every element and releases the buffer. O(1). */
  clear(): void {
    if (this.count === 0) return;
    this.buffer = new Array<T | undefined>(INITIAL_CAPACITY);
    this.head = 0;
    this.count = 0;
    this.notify();
  }

  /** Elements from front to back. O(n). */
  toArray(): T[] {
    return [...this];
  }

  /**
   * Iterates lazily from front to back. Throws {@link ConcurrentModificationError} if the deque changes meanwhile.
   */
  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items());
  }

  private *items(): Generator<T> {
    for (let i = 0; i < this.count; i++) {
      yield this.buffer[this.index(i)] as T;
    }
  }

  private index(offset: number): number {
    return (this.head + offset) % this.buffer.length;
  }

  private growIfFull(): void {
    if (this.count < this.buffer.length) return;
    const next = new Array<T | undefined>(this.buffer.length * 2);
    for (let i = 0; i < this.count; i++) next[i] = this.buffer[this.index(i)];
    this.buffer = next;
    this.head = 0;
    this.probe?.count('resize');
  }
}
