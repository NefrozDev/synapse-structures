/** Orders two values: negative when `a < b`, positive when `a > b`, `0` when equal. */
export type Comparator<T> = (a: T, b: T) => number;

/**
 * Comparator argument of the ordered structures (`BinaryHeap`, `PriorityQueue`,
 * `BinarySearchTree`, `AVLTree`). It is optional only when `T` is a number or string type, which
 * {@link defaultCompare} orders; any other element type has no natural order, so the comparator
 * is required. Without this, `new AVLTree<{ id: number }>()` would compile and treat every
 * object as equal.
 */
export type ComparatorArgs<T> = [T] extends [number | string]
  ? [compare?: Comparator<T> | undefined]
  : [compare: Comparator<T>];

/**
 * Natural ordering of numbers and strings (`<` and `>`). Used when no comparator is given; supply your own for any other element type.
 */
export function defaultCompare(a: number | string, b: number | string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
