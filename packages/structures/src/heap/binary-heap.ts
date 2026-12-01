import type { Collection } from '../core/collection';
import {
  defaultCompare,
  type Comparator,
  type ComparatorArgs,
} from '../core/compare';
import { Observable } from '../core/observable';

/** Array-backed min-heap (the smallest element according to `compare` is on top). */
export class BinaryHeap<T> extends Observable implements Collection<T> {
  private items: T[] = [];
  private readonly compare: Comparator<T>;

  /**
   * Creates an empty min-heap.
   *
   * @param compare - Orders elements; the smallest one is on top. Optional only for number and string elements, which `defaultCompare` orders.
   */
  constructor(...compare: ComparatorArgs<T>) {
    super();
    // ComparatorArgs only lets the comparator be omitted when T is a number or string type.
    this.compare = compare[0] ?? (defaultCompare as Comparator<T>);
  }

  /**
   * Builds a heap in O(n) using bottom-up heapify.
   *
   * @param source - Elements to add.
   * @param compare - As in the constructor.
   */
  static from<T>(
    source: Iterable<T>,
    ...compare: ComparatorArgs<T>
  ): BinaryHeap<T> {
    const heap = new BinaryHeap<T>(...compare);
    heap.items = [...source];
    for (let i = (heap.items.length >> 1) - 1; i >= 0; i--)
      heap.siftDown(heap.items, i);
    return heap;
  }

  /** Number of elements. */
  get size(): number {
    return this.items.length;
  }

  /** Whether the heap is empty. */
  isEmpty(): boolean {
    return this.items.length === 0;
  }

  /** Adds `value`. O(log n). */
  push(value: T): void {
    this.items.push(value);
    this.siftUp(this.items, this.items.length - 1);
    this.notify();
  }

  /**
   * Removes and returns the smallest element, or `undefined` (without notifying) when empty. O(log n).
   */
  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.extractTop(this.items);
    this.notify();
    return top;
  }

  /** Returns the smallest element without removing it, or `undefined` when empty. O(1). */
  peek(): T | undefined {
    return this.items[0];
  }

  /** Removes every element. O(1). */
  clear(): void {
    if (this.items.length === 0) return;
    this.items = [];
    this.notify();
  }

  /** Returns the elements in ascending order without modifying the heap. */
  toSortedArray(): T[] {
    const copy = [...this.items];
    const sorted: T[] = [];
    while (copy.length > 0) sorted.push(this.extractTop(copy));
    return sorted;
  }

  /** Heap order, not sorted order. */
  toArray(): T[] {
    return [...this];
  }

  /**
   * Iterates over a snapshot in heap order (not sorted). O(n) up front; use {@link BinaryHeap.toSortedArray} for sorted output.
   */
  [Symbol.iterator](): Iterator<T> {
    return this.guard([...this.items]);
  }

  // Removes the root of `heap` (a heap-ordered array) and restores the invariant.
  private extractTop(heap: T[]): T {
    const top = heap[0] as T;
    const last = heap.pop() as T;
    if (heap.length > 0) {
      heap[0] = last;
      this.siftDown(heap, 0);
    }
    return top;
  }

  private siftUp(heap: T[], from: number): void {
    let i = from;
    const value = heap[i] as T;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const parentValue = heap[parent] as T;
      if (this.cmp(this.compare, value, parentValue) >= 0) break;
      heap[i] = parentValue;
      i = parent;
    }
    heap[i] = value;
  }

  private siftDown(heap: T[], from: number): void {
    const n = heap.length;
    let i = from;
    const value = heap[i] as T;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= n) break;
      if (
        child + 1 < n &&
        this.cmp(this.compare, heap[child + 1] as T, heap[child] as T) < 0
      ) {
        child++;
      }
      if (this.cmp(this.compare, heap[child] as T, value) >= 0) break;
      heap[i] = heap[child] as T;
      i = child;
    }
    heap[i] = value;
  }
}
