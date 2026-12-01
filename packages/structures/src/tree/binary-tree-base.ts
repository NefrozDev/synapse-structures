import type { Collection } from '../core/collection';
import { defaultCompare, type Comparator } from '../core/compare';
import { Observable } from '../core/observable';
import {
  inOrderNodes,
  levelOrderNodes,
  postOrderNodes,
  preOrderNodes,
} from './traversals';
import type { BinaryLinks } from './tree-node';

/** Node shape every sorted binary tree shares: a value plus child links of its own type. */
export interface ValueNode<T, N> extends BinaryLinks<N> {
  value: T;
}

/**
 * Shared read-side of the sorted-set binary trees (BST, AVL): searches, ordered queries,
 * traversal wiring and bookkeeping. Subclasses own `add`/`delete` and the balancing strategy.
 */
export abstract class BinaryTreeBase<T, N extends ValueNode<T, N>>
  extends Observable
  implements Collection<T>
{
  /** Root node, or `undefined` when empty. */
  protected root: N | undefined;
  /** Number of elements. */
  protected count = 0;

  /** Total order on elements. */
  protected readonly compare: Comparator<T>;

  /**
   * @param compare - Total order on elements. `undefined` selects `defaultCompare`: subclasses
   * take `ComparatorArgs`, which only allows that for number and string elements.
   */
  protected constructor(compare: Comparator<T> | undefined) {
    super();
    this.compare = compare ?? (defaultCompare as Comparator<T>);
  }

  /**
   * Inserts `value`. Returns `false` (and does not notify) when an equal element is already stored.
   */
  abstract add(value: T): boolean;
  /** Removes `value`. Returns `false` (and does not notify) when absent. */
  abstract delete(value: T): boolean;

  /** Number of elements. */
  get size(): number {
    return this.count;
  }

  /** Whether the tree is empty. */
  isEmpty(): boolean {
    return this.count === 0;
  }

  /** Whether an element equal to `value` (per the comparator) is stored. */
  has(value: T): boolean {
    let node = this.root;
    while (node) {
      this.probe?.count('visit');
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) return true;
      node = c < 0 ? node.left : node.right;
    }
    return false;
  }

  /** Smallest element, or `undefined` when empty. */
  min(): T | undefined {
    return this.extreme('left');
  }

  /** Largest element, or `undefined` when empty. */
  max(): T | undefined {
    return this.extreme('right');
  }

  /** Greatest element <= `value`, or `undefined`. */
  floor(value: T): T | undefined {
    let best: N | undefined;
    let node = this.root;
    while (node) {
      this.probe?.count('visit');
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) return node.value;
      if (c < 0) {
        node = node.left;
      } else {
        best = node;
        node = node.right;
      }
    }
    return best?.value;
  }

  /** Smallest element >= `value`, or `undefined`. */
  ceiling(value: T): T | undefined {
    let best: N | undefined;
    let node = this.root;
    while (node) {
      this.probe?.count('visit');
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) return node.value;
      if (c > 0) {
        node = node.right;
      } else {
        best = node;
        node = node.left;
      }
    }
    return best?.value;
  }

  /** Number of nodes on the longest root-to-leaf path: 0 when empty, 1 for a single node. */
  abstract height(): number;

  /** Removes every element. O(1). */
  clear(): void {
    if (this.count === 0) return;
    this.root = undefined;
    this.count = 0;
    this.notify();
  }

  /**
   * Lazily yields elements root first, then the left and right subtrees. Throws {@link ConcurrentModificationError} if the tree changes meanwhile.
   */
  preOrder(): Generator<T> {
    return this.guard(this.visiting(preOrderNodes(this.root)));
  }

  /**
   * Lazily yields elements in ascending order. Throws {@link ConcurrentModificationError} if the tree changes meanwhile.
   */
  inOrder(): Generator<T> {
    return this.guard(this.visiting(inOrderNodes(this.root)));
  }

  /**
   * Lazily yields the left and right subtrees, then the root. Throws {@link ConcurrentModificationError} if the tree changes meanwhile.
   */
  postOrder(): Generator<T> {
    return this.guard(this.visiting(postOrderNodes(this.root)));
  }

  /**
   * Lazily yields elements level by level, top to bottom (breadth-first). Throws {@link ConcurrentModificationError} if the tree changes meanwhile.
   */
  levelOrder(): Generator<T> {
    return this.guard(this.visiting(levelOrderNodes(this.root)));
  }

  /** Elements in ascending order. O(n). */
  toArray(): T[] {
    return [...this];
  }

  /** Iterates in ascending order; same as `inOrder()`. */
  [Symbol.iterator](): Iterator<T> {
    return this.inOrder();
  }

  /** Follows `side` links from the root: one `visit` per node expanded. */
  private extreme(side: 'left' | 'right'): T | undefined {
    let node = this.root;
    while (node) {
      this.probe?.count('visit');
      const next: N | undefined = node[side];
      if (!next) return node.value;
      node = next;
    }
    return undefined;
  }

  // Counts one `visit` per node actually pulled by the consumer.
  private *visiting(nodes: Iterable<N>): Generator<T> {
    for (const node of nodes) {
      this.probe?.count('visit');
      yield node.value;
    }
  }
}
