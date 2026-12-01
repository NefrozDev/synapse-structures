import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';

/** LIFO stack. Iteration goes from the top to the bottom. */
export class Stack<T> extends Observable implements Collection<T> {
  private readonly items: T[] = [];

  /**
   * Builds a stack by pushing `source` in order, so its last element ends up on top. No notification.
   */
  static from<T>(source: Iterable<T>): Stack<T> {
    const stack = new Stack<T>();
    for (const value of source) stack.push(value);
    return stack;
  }

  /** Number of elements. */
  get size(): number {
    return this.items.length;
  }

  /** Whether the stack is empty. */
  isEmpty(): boolean {
    return this.items.length === 0;
  }

  /** Pushes `value` on top. O(1) amortized. */
  push(value: T): void {
    this.items.push(value);
    this.notify();
  }

  /** Removes and returns the top element, or `undefined` (without notifying) when empty. O(1). */
  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const value = this.items.pop();
    this.notify();
    return value;
  }

  /** Returns the top element without removing it, or `undefined` when empty. O(1). */
  peek(): T | undefined {
    return this.items[this.items.length - 1];
  }

  /** Removes every element. O(n). */
  clear(): void {
    if (this.items.length === 0) return;
    this.items.length = 0;
    this.notify();
  }

  /** Elements from top to bottom. O(n). */
  toArray(): T[] {
    return [...this];
  }

  /**
   * Iterates lazily from top to bottom. Throws {@link ConcurrentModificationError} if the stack changes meanwhile.
   */
  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.topDown());
  }

  private *topDown(): Generator<T> {
    for (let i = this.items.length - 1; i >= 0; i--) {
      yield this.items[i] as T;
    }
  }
}
