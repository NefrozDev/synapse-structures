import { describe, test } from 'vitest';
import { BinaryHeap } from '../src';
import { N, randomInts } from './data';

const values = randomInts(N);
const filled = BinaryHeap.from(values);

describe(`BinaryHeap (${N} numbers)`, () => {
  test('push and pop', async ({ bench }) => {
    await bench.compare(
      bench('push one by one', () => {
        const heap = new BinaryHeap<number>();
        for (const value of values) heap.push(value);
      }),
      bench('from() with bottom-up heapify', () => {
        BinaryHeap.from(values);
      }),
      bench('pop everything (toSortedArray)', () => {
        // Works on a copy, so the shared heap is never mutated between runs.
        filled.toSortedArray();
      }),
      bench('Array#sort, for reference', () => {
        [...values].sort((a, b) => a - b);
      }),
    );
  });
});
