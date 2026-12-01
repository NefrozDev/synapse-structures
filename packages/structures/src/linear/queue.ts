import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';
import { attachProbe } from '../core/probe';
import { Deque } from './deque';

/** FIFO queue built on a {@link Deque}. */
export class Queue<T> extends Observable implements Collection<T> {
  private readonly items = new Deque<T>();

  /** Builds a queue by enqueueing `source` in order. No notification. */
  static from<T>(source: Iterable<T>): Queue<T> {
    const queue = new Queue<T>();
    for (const value of source) queue.enqueue(value);
    return queue;
  }

  /** Number of elements. */
  get size(): number {
    return this.items.size;
  }

  /** Whether the queue is empty. */
  isEmpty(): boolean {
    return this.items.isEmpty();
  }

  /** Adds `value` at the back. O(1) amortized. */
  enqueue(value: T): void {
    // The inner deque owns the buffer, so it must report resizes to our probe.
    attachProbe(this.items, this.probe);
    this.items.pushBack(value);
    this.notify();
  }

  /** Removes and returns the front element, or `undefined` (without notifying) when empty. O(1). */
  dequeue(): T | undefined {
    if (this.items.isEmpty()) return undefined;
    const value = this.items.popFront();
    this.notify();
    return value;
  }

  /** Returns the front element without removing it, or `undefined` when empty. O(1). */
  peek(): T | undefined {
    return this.items.peekFront();
  }

  /** Removes every element. O(1). */
  clear(): void {
    if (this.items.isEmpty()) return;
    this.items.clear();
    this.notify();
  }

  /** Elements from front to back. O(n). */
  toArray(): T[] {
    return [...this];
  }

  /**
   * Iterates from front to back over a snapshot taken up front (O(n) time and memory), still failing fast on modification.
   */
  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items.toArray());
  }
}
