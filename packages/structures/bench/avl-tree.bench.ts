import { describe, test } from 'vitest';
import { AVLTree, BinarySearchTree } from '../src';
import { N, randomInts } from './data';

const values = randomInts(N);
const ascending = Array.from({ length: 2_000 }, (_, i) => i);
const avl = AVLTree.from(values);
// Random input keeps the plain BST balanced on average, so lookups are comparable here.
const bst = BinarySearchTree.from(values);

describe('AVLTree', () => {
  test(`add ${N} random numbers`, async ({ bench }) => {
    await bench.compare(
      bench('AVLTree', () => {
        const tree = new AVLTree<number>();
        for (const value of values) tree.add(value);
      }),
      bench('BinarySearchTree', () => {
        const tree = new BinarySearchTree<number>();
        for (const value of values) tree.add(value);
      }),
    );
  });

  // Sorted input degenerates a plain BST into a list: n adds cost O(n^2) comparisons.
  test(`add ${ascending.length} ascending numbers`, async ({ bench }) => {
    await bench.compare(
      bench('AVLTree', () => {
        const tree = new AVLTree<number>();
        for (const value of ascending) tree.add(value);
      }),
      bench('BinarySearchTree', () => {
        const tree = new BinarySearchTree<number>();
        for (const value of ascending) tree.add(value);
      }),
    );
  });

  test(`has() on a tree of ${N} numbers`, async ({ bench }) => {
    await bench.compare(
      bench('AVLTree', () => {
        for (let i = 0; i < 10_000; i++) avl.has(values[i] as number);
      }),
      bench('BinarySearchTree', () => {
        for (let i = 0; i < 10_000; i++) bst.has(values[i] as number);
      }),
    );
  });
});
