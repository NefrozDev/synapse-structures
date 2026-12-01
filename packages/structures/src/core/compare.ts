/** Orders two values: negative when `a < b`, positive when `a > b`, `0` when equal. */
export type Comparator<T> = (a: T, b: T) => number;

/**
 * Natural ordering of numbers and strings (`<` and `>`). Used when no comparator is given; supply your own for any other element type.
 */
export function defaultCompare(a: number | string, b: number | string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
