export type Comparator<T> = (a: T, b: T) => number;

export function defaultCompare(a: number | string, b: number | string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
