/** SameValueZero: like `===` but NaN equals NaN (the equality used by Map and Array#includes). */
export function sameValueZero(a: unknown, b: unknown): boolean {
  return a === b || (Number.isNaN(a) && Number.isNaN(b));
}
