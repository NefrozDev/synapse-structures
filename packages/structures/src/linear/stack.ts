import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';

/** LIFO stack. Iteration goes from the top to the bottom. */
export class Stack<T> extends Observable implements Collection<T> {
  private readonly items: T[] = [];

  static from<T>(source: Iterable<T>): Stack<T> {
    const stack = new Stack<T>();
    for (const value of source) stack.push(value);
    return stack;
  }

  get size(): number {
    return this.items.length;
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  push(value: T): void {
    this.items.push(value);
    this.notify();
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const value = this.items.pop();
    this.notify();
    return value;
  }

  peek(): T | undefined {
    return this.items[this.items.length - 1];
  }

  clear(): void {
    if (this.items.length === 0) return;
    this.items.length = 0;
    this.notify();
  }

  toArray(): T[] {
    return [...this];
  }

  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.topDown());
  }

  private *topDown(): Generator<T> {
    for (let i = this.items.length - 1; i >= 0; i--) {
      yield this.items[i] as T;
    }
  }
}
