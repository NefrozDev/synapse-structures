/**
 * Common read API of every collection: a size, an emptiness check, a reset and an array snapshot.
 */
export interface Collection<T> extends Iterable<T> {
  /** Number of elements currently stored. */
  readonly size: number;
  /** Whether the collection holds no element. */
  isEmpty(): boolean;
  /** Removes every element. Does nothing, and does not notify, when already empty. */
  clear(): void;
  /** Returns the elements as a new array, in iteration order. */
  toArray(): T[];
}
