import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';
import { attachProbe } from '../core/probe';
import { Deque } from './deque';

/** FIFO queue built on a {@link Deque}. */
export class Queue<T> extends Observable implements Collection<T> {
  private readonly items = new Deque<T>();

  static from<T>(source: Iterable<T>): Queue<T> {
    const queue = new Queue<T>();
    for (const value of source) queue.enqueue(value);
    return queue;
  }

  get size(): number {
    return this.items.size;
  }

  isEmpty(): boolean {
    return this.items.isEmpty();
  }

  enqueue(value: T): void {
    // The inner deque owns the buffer, so it must report resizes to our probe.
    attachProbe(this.items, this.probe);
    this.items.pushBack(value);
    this.notify();
  }

  dequeue(): T | undefined {
    if (this.items.isEmpty()) return undefined;
    const value = this.items.popFront();
    this.notify();
    return value;
  }

  peek(): T | undefined {
    return this.items.peekFront();
  }

  clear(): void {
    if (this.items.isEmpty()) return;
    this.items.clear();
    this.notify();
  }

  toArray(): T[] {
    return [...this];
  }

  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items.toArray());
  }
}
