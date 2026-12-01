import type { Collection } from '../core/collection';
import { sameValueZero } from '../core/equality';
import { Observable } from '../core/observable';

interface ListNode<T> {
  value: T;
  next: ListNode<T> | undefined;
  prev: ListNode<T> | undefined;
}

/** Doubly linked list; index lookups walk from the nearer end. */
export class DoublyLinkedList<T> extends Observable implements Collection<T> {
  private head: ListNode<T> | undefined;
  private tail: ListNode<T> | undefined;
  private count = 0;

  /** Builds a list by appending `source` in order. No notification. */
  static from<T>(source: Iterable<T>): DoublyLinkedList<T> {
    const list = new DoublyLinkedList<T>();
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
    const node: ListNode<T> = { value, next: undefined, prev: this.tail };
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.count++;
    this.notify();
  }

  /** Adds `value` at the start. O(1). */
  prepend(value: T): void {
    const node: ListNode<T> = { value, next: this.head, prev: undefined };
    if (this.head) this.head.prev = node;
    else this.tail = node;
    this.head = node;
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
    const after = this.nodeAt(i) as ListNode<T>;
    const before = after.prev as ListNode<T>;
    const node: ListNode<T> = { value, next: after, prev: before };
    before.next = node;
    after.prev = node;
    this.count++;
    this.notify();
  }

  /** Removes and returns the element at `i`, or `undefined` (without notifying) when out of range. */
  removeAt(i: number): T | undefined {
    const node = this.nodeAt(i);
    return node ? this.unlink(node) : undefined;
  }

  /** Removes and returns the last element, or `undefined` (without notifying) when empty. O(1). */
  removeLast(): T | undefined {
    return this.tail ? this.unlink(this.tail) : undefined;
  }

  /** Removes the first element equal to `value` (SameValueZero). Returns whether one was removed. */
  remove(value: T): boolean {
    for (let node = this.head; node; node = node.next) {
      this.probe?.count('visit');
      if (sameValueZero(node.value, value)) {
        this.unlink(node);
        return true;
      }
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
    let node = this.head;
    while (node) {
      const next: ListNode<T> | undefined = node.next;
      node.next = node.prev;
      node.prev = next;
      node = next;
    }
    [this.head, this.tail] = [this.tail, this.head];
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

  /** Iterates from tail to head, with the same fail-fast guarantee as forward iteration. */
  reversed(): Generator<T> {
    return this.guard(this.reverseItems());
  }

  private *items(): Generator<T> {
    for (let node = this.head; node; node = node.next) yield node.value;
  }

  private *reverseItems(): Generator<T> {
    for (let node = this.tail; node; node = node.prev) yield node.value;
  }

  private unlink(node: ListNode<T>): T {
    if (node.prev) node.prev.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
    this.count--;
    this.notify();
    return node.value;
  }

  private nodeAt(i: number): ListNode<T> | undefined {
    if (!Number.isInteger(i) || i < 0 || i >= this.count) return undefined;
    let node: ListNode<T>;
    this.probe?.count('visit');
    if (i < this.count / 2) {
      node = this.head as ListNode<T>;
      for (let k = 0; k < i; k++) {
        node = node.next as ListNode<T>;
        this.probe?.count('visit');
      }
    } else {
      node = this.tail as ListNode<T>;
      for (let k = this.count - 1; k > i; k--) {
        node = node.prev as ListNode<T>;
        this.probe?.count('visit');
      }
    }
    return node;
  }
}
