import { Observable } from '../core/observable';

/** Fixed-size Fenwick (binary indexed) tree for point updates and prefix/range sums. */
export class FenwickTree extends Observable implements Iterable<number> {
  private readonly n: number;
  // 1-based: tree[j] holds the sum of the (j & -j) elements ending at j.
  private readonly tree: number[];

  /**
   * Builds the tree in O(n).
   *
   * @param sizeOrValues - A size (all zeros) or the initial values. Values must be finite numbers; throws `RangeError` otherwise.
   */
  constructor(sizeOrValues: number | readonly number[]) {
    super();
    if (typeof sizeOrValues === 'number') {
      if (!Number.isInteger(sizeOrValues) || sizeOrValues < 0) {
        throw new RangeError(`Invalid size ${sizeOrValues}`);
      }
      this.n = sizeOrValues;
      this.tree = new Array<number>(this.n + 1).fill(0);
      return;
    }
    if (!sizeOrValues.every(Number.isFinite)) {
      throw new RangeError('Values must be finite numbers');
    }
    this.n = sizeOrValues.length;
    this.tree = new Array<number>(this.n + 1).fill(0);
    // O(n) build: push each node's total into its parent.
    for (let j = 1; j <= this.n; j++) {
      this.tree[j] = (this.tree[j] ?? 0) + (sizeOrValues[j - 1] as number);
      const parent = j + (j & -j);
      if (parent <= this.n)
        this.tree[parent] = (this.tree[parent] ?? 0) + (this.tree[j] as number);
    }
  }

  /** Number of elements (fixed at construction). */
  get size(): number {
    return this.n;
  }

  /**
   * Adds `delta` to the element at index `i`. O(log n). A zero delta is a no-op. Throws `RangeError` for an out-of-range index or a non-finite delta.
   */
  add(i: number, delta: number): void {
    this.checkIndex(i);
    if (!Number.isFinite(delta)) {
      throw new RangeError(`Invalid delta ${delta}`);
    }
    if (delta === 0) return;
    // `j & -j` isolates the lowest set bit: the step to the next node covering this index.
    for (let j = i + 1; j <= this.n; j += j & -j) {
      this.probe?.count('visit');
      this.tree[j] = (this.tree[j] as number) + delta;
    }
    this.notify();
  }

  /** Sum of the elements `[0, i]`, inclusive. */
  prefixSum(i: number): number {
    this.checkIndex(i);
    return this.sumFirst(i + 1);
  }

  /** Sum of the elements in the half-open range `[start, end)`. */
  rangeSum(start: number, end: number): number {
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
    return this.sumFirst(end) - this.sumFirst(start);
  }

  /** Element at index `i`. O(log n). Throws `RangeError` when `i` is out of range. */
  get(i: number): number {
    this.checkIndex(i);
    return this.rangeSum(i, i + 1);
  }

  /**
   * Iterates over the elements by index. The raw values are rebuilt first, so this costs O(n) time and memory up front.
   */
  [Symbol.iterator](): Iterator<number> {
    return this.guard(this.items());
  }

  private *items(): Generator<number> {
    // Invert the O(n) build: subtract each node's total from its parent to recover raw values.
    const raw = [...this.tree];
    for (let j = 1; j <= this.n; j++) {
      const parent = j + (j & -j);
      if (parent <= this.n)
        raw[parent] = (raw[parent] as number) - (this.tree[j] as number);
    }
    for (let j = 1; j <= this.n; j++) yield raw[j] as number;
  }

  /** Sum of the first `count` elements. */
  private sumFirst(count: number): number {
    let total = 0;
    for (let j = count; j > 0; j -= j & -j) {
      this.probe?.count('visit');
      total += this.tree[j] as number;
    }
    return total;
  }

  private checkIndex(i: number): void {
    if (!Number.isInteger(i) || i < 0 || i >= this.n) {
      throw new RangeError(`Index ${i} out of range for size ${this.n}`);
    }
  }
}
