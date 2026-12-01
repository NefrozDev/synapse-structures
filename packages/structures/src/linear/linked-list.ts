import type { Collection } from '../core/collection';
import { sameValueZero } from '../core/equality';
import { Observable } from '../core/observable';

interface ListNode<T> {
  value: T;
  next: ListNode<T> | undefined;
}

/** Singly linked list with head and tail pointers. */
export class LinkedList<T> extends Observable implements Collection<T> {
  private head: ListNode<T> | undefined;
  private tail: ListNode<T> | undefined;
  private count = 0;

  /** Builds a list by appending `source` in order. No notification. */
  static from<T>(source: Iterable<T>): LinkedList<T> {
    const list = new LinkedList<T>();
    for (const value of source) list.append(value);
    return list;
  }

  /** Number of elements. */
  get size(): number {
    return this.count;
  }

  /** Whether the list is empty. */
  isEmpty(): boolean {
    return this.count === 0;
  }

  /** Adds `value` at the end. O(1). */
  append(value: T): void {
    const node: ListNode<T> = { value, next: undefined };
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.count++;
    this.notify();
  }

  /** Adds `value` at the start. O(1). */
  prepend(value: T): void {
    const node: ListNode<T> = { value, next: this.head };
    this.head = node;
    this.tail ??= node;
    this.count++;
    this.notify();
  }

  /** Inserts so that the new value ends up at index `i`. Throws `RangeError` unless `0 <= i <= size`. */
  insertAt(i: number, value: T): void {
    if (!Number.isInteger(i) || i < 0 || i > this.count) {
      throw new RangeError(`Index ${i} is out of range [0, ${this.count}]`);
    }
    if (i === 0) {
      this.prepend(value);
      return;
    }
    if (i === this.count) {
      this.append(value);
      return;
    }
    const before = this.nodeAt(i - 1) as ListNode<T>;
    before.next = { value, next: before.next };
    this.count++;
    this.notify();
  }

  /** Removes and returns the element at `i`, or `undefined` (without notifying) when out of range. */
  removeAt(i: number): T | undefined {
    if (!Number.isInteger(i) || i < 0 || i >= this.count) return undefined;
    let removed: ListNode<T>;
    if (i === 0) {
      removed = this.head as ListNode<T>;
      this.head = removed.next;
      if (!this.head) this.tail = undefined;
    } else {
      const before = this.nodeAt(i - 1) as ListNode<T>;
      removed = before.next as ListNode<T>;
      before.next = removed.next;
      if (!removed.next) this.tail = before;
    }
    this.count--;
    this.notify();
    return removed.value;
  }

  /** Removes the first element equal to `value` (SameValueZero). Returns whether one was removed. */
  remove(value: T): boolean {
    let previous: ListNode<T> | undefined;
    let current = this.head;
    while (current) {
      this.probe?.count('visit');
      if (sameValueZero(current.value, value)) {
        if (previous) previous.next = current.next;
        else this.head = current.next;
        if (!current.next) this.tail = previous;
        this.count--;
        this.notify();
        return true;
      }
      previous = current;
      current = current.next;
    }
    return false;
  }

  /** Index of the first element equal to `value` (SameValueZero), or -1. */
  indexOf(value: T): number {
    let index = 0;
    for (let node = this.head; node; node = node.next, index++) {
      this.probe?.count('visit');
      if (sameValueZero(node.value, value)) return index;
    }
    return -1;
  }

  /** Element at `i`, or `undefined` when out of range. */
  at(i: number): T | undefined {
    return this.nodeAt(i)?.value;
  }

  /** Reverses in place. A list of 0 or 1 items is unchanged, so it does not notify. */
  reverse(): void {
    if (this.count < 2) return;
    let previous: ListNode<T> | undefined;
    let current = this.head;
    while (current) {
      const next: ListNode<T> | undefined = current.next;
      current.next = previous;
      previous = current;
      current = next;
    }
    this.tail = this.head;
    this.head = previous;
    this.notify();
  }

  /** Removes every element. O(1). */
  clear(): void {
    if (this.count === 0) return;
    this.head = undefined;
    this.tail = undefined;
    this.count = 0;
    this.notify();
  }

  /** Elements from head to tail. O(n). */
  toArray(): T[] {
    return [...this];
  }

  /**
   * Iterates lazily from head to tail. Throws {@link ConcurrentModificationError} if the list changes meanwhile.
   */
  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items());
  }

  private *items(): Generator<T> {
    for (let node = this.head; node; node = node.next) yield node.value;
  }

  private nodeAt(i: number): ListNode<T> | undefined {
    if (!Number.isInteger(i) || i < 0 || i >= this.count) return undefined;
    let node = this.head as ListNode<T>;
    this.probe?.count('visit');
    for (let k = 0; k < i; k++) {
      node = node.next as ListNode<T>;
      this.probe?.count('visit');
    }
    return node;
  }
}
