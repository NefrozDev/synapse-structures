import { Observable } from '../core/observable';

/**
 * Fixed-size segment tree (iterative, bottom-up) for associative range queries.
 * `combine` must be associative and `identity` its neutral element; it need not be commutative.
 */
export class SegmentTree<T> extends Observable implements Iterable<T> {
  private readonly n: number;
  // Leaves live at [n, 2n); node i has children 2i and 2i + 1. Slot 0 is unused.
  private readonly nodes: T[];

  /**
   * Builds the tree in O(n).
   *
   * @param values - Initial leaf values; the tree has a fixed size of `values.length`.
   * @param combine - Associative merge of two values (it need not be commutative).
   * @param identity - Neutral element of `combine`, returned for empty ranges.
   */
  constructor(
    values: readonly T[],
    private readonly combine: (a: T, b: T) => T,
    private readonly identity: T,
  ) {
    super();
    this.n = values.length;
    this.nodes = new Array<T>(2 * this.n).fill(identity);
    for (let i = 0; i < this.n; i++) this.nodes[this.n + i] = values[i] as T;
    for (let i = this.n - 1; i >= 1; i--) {
      this.nodes[i] = combine(this.node(2 * i), this.node(2 * i + 1));
    }
  }

  /** Number of values (fixed at construction). */
  get size(): number {
    return this.n;
  }

  /** Value at index `i`. O(1). Throws `RangeError` when `i` is out of range. */
  get(i: number): T {
    this.checkIndex(i);
    return this.node(this.n + i);
  }

  /**
   * Sets the value at index `i` and recomputes its ancestors. O(log n). Does nothing, and does not notify, when the value is unchanged (`Object.is`). Throws `RangeError` when `i` is out of range.
   */
  update(i: number, value: T): void {
    this.checkIndex(i);
    if (Object.is(this.node(this.n + i), value)) return;
    let p = this.n + i;
    this.probe?.count('visit');
    this.nodes[p] = value;
    while (p > 1) {
      p >>= 1;
      this.probe?.count('visit');
      this.nodes[p] = this.combine(this.node(2 * p), this.node(2 * p + 1));
    }
    this.notify();
  }

  /** Combines the values in the half-open range `[start, end)`; `identity` when empty. */
  query(start: number, end: number): T {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > this.n ||
      start > end
    ) {
      throw new RangeError(
        `Invalid range [${start}, ${end}) for size ${this.n}`,
      );
    }
    if (start === end) return this.identity;
    // Keep the left and right accumulators apart so combine stays in left-to-right order.
    let left = this.identity;
    let right = this.identity;
    let l = start + this.n;
    let r = end + this.n;
    while (l < r) {
      if (l & 1) {
        this.probe?.count('visit');
        left = this.combine(left, this.node(l++));
      }
      if (r & 1) {
        this.probe?.count('visit');
        right = this.combine(this.node(--r), right);
      }
      l >>= 1;
      r >>= 1;
    }
    return this.combine(left, right);
  }

  /**
   * Iterates over the values by index. Throws {@link ConcurrentModificationError} if the tree is updated meanwhile.
   */
  [Symbol.iterator](): Iterator<T> {
    return this.guard(this.items());
  }

  private *items(): Generator<T> {
    for (let i = 0; i < this.n; i++) yield this.node(this.n + i);
  }

  private node(i: number): T {
    return this.nodes[i] as T;
  }

  private checkIndex(i: number): void {
    if (!Number.isInteger(i) || i < 0 || i >= this.n) {
      throw new RangeError(`Index ${i} out of range for size ${this.n}`);
    }
  }
}
