import type { Collection } from '../core/collection';
import type { ComparatorArgs } from '../core/compare';
import { Observable } from '../core/observable';
import { attachProbe } from '../core/probe';
import { BinaryHeap } from './binary-heap';

/** Min-priority queue built on a {@link BinaryHeap}. */
export class PriorityQueue<T> extends Observable implements Collection<T> {
  private items: BinaryHeap<T>;

  /**
   * Creates an empty min-priority queue.
   *
   * @param compare - Orders elements; the smallest one has the highest priority. Optional only for number and string elements, which `defaultCompare` orders.
   */
  constructor(...compare: ComparatorArgs<T>) {
    super();
    this.items = new BinaryHeap<T>(...compare);
  }

  /**
   * Builds a queue from `source` in O(n). No notification.
   *
   * @param source - Elements to add.
   * @param compare - As in the constructor.
   */
  static from<T>(
    source: Iterable<T>,
    ...compare: ComparatorArgs<T>
  ): PriorityQueue<T> {
    const queue = new PriorityQueue<T>(...compare);
    queue.items = BinaryHeap.from(source, ...compare);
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

  /** Adds `value`. O(log n). */
  enqueue(value: T): void {
    // The inner heap runs the comparator, so it must report to our probe.
    attachProbe(this.items, this.probe);
    this.items.push(value);
    this.notify();
  }

  /**
   * Removes and returns the smallest element, or `undefined` (without notifying) when empty. O(log n).
   */
  dequeue(): T | undefined {
    if (this.items.isEmpty()) return undefined;
    attachProbe(this.items, this.probe);
    const value = this.items.pop();
    this.notify();
    return value;
  }

  /** Returns the smallest element without removing it, or `undefined` when empty. O(1). */
  peek(): T | undefined {
    return this.items.peek();
  }

  /** Removes every element. O(1). */
  clear(): void {
    if (this.items.isEmpty()) return;
    this.items.clear();
    this.notify();
  }

  /** Returns the elements in priority order (smallest first) without modifying the queue or notifying. O(n log n). */
  toSortedArray(): T[] {
    // The inner heap runs the comparator, so it must report to our probe.
    attachProbe(this.items, this.probe);
    return this.items.toSortedArray();
  }

  /** Heap order, not priority order; use toSortedArray() or dequeue() for ordered access. */
  toArray(): T[] {
    return [...this];
  }

  /** Iterates over a snapshot in heap order (not priority order). O(n) up front. */
  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items.toArray());
  }
}
