import type { Collection } from '../core/collection';
import type { Comparator } from '../core/compare';
import { Observable } from '../core/observable';
import { attachProbe } from '../core/probe';
import { BinaryHeap } from './binary-heap';

/** Min-priority queue built on a {@link BinaryHeap}. */
export class PriorityQueue<T> extends Observable implements Collection<T> {
  private items: BinaryHeap<T>;

  constructor(compare?: Comparator<T>) {
    super();
    this.items = new BinaryHeap<T>(compare);
  }

  static from<T>(source: Iterable<T>, compare?: Comparator<T>): PriorityQueue<T> {
    const queue = new PriorityQueue<T>(compare);
    queue.items = BinaryHeap.from(source, compare);
    return queue;
  }

  get size(): number {
    return this.items.size;
  }

  isEmpty(): boolean {
    return this.items.isEmpty();
  }

  enqueue(value: T): void {
    // The inner heap runs the comparator, so it must report to our probe.
    attachProbe(this.items, this.probe);
    this.items.push(value);
    this.notify();
  }

  dequeue(): T | undefined {
    if (this.items.isEmpty()) return undefined;
    attachProbe(this.items, this.probe);
    const value = this.items.pop();
    this.notify();
    return value;
  }

  peek(): T | undefined {
    return this.items.peek();
  }

  clear(): void {
    if (this.items.isEmpty()) return;
    this.items.clear();
    this.notify();
  }

  /** Heap order, not priority order; use dequeue() for ordered access. */
  toArray(): T[] {
    return [...this];
  }

  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items.toArray());
  }
}
