import type { Collection } from '../core/collection';
import { defaultCompare, type Comparator } from '../core/compare';
import { Observable } from '../core/observable';
import { inOrderNodes, levelOrderNodes, postOrderNodes, preOrderNodes } from './traversals';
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
  protected root: N | undefined;
  protected count = 0;

  protected constructor(protected readonly compare: Comparator<T> = defaultCompare as Comparator<T>) {
    super();
  }

  abstract add(value: T): boolean;
  abstract delete(value: T): boolean;

  get size(): number {
    return this.count;
  }

  isEmpty(): boolean {
    return this.count === 0;
  }

  has(value: T): boolean {
    let node = this.root;
    while (node) {
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) return true;
      node = c < 0 ? node.left : node.right;
    }
    return false;
  }

  min(): T | undefined {
    let node = this.root;
    while (node?.left) node = node.left;
    return node?.value;
  }

  max(): T | undefined {
    let node = this.root;
    while (node?.right) node = node.right;
    return node?.value;
  }

  /** Greatest element <= `value`, or `undefined`. */
  floor(value: T): T | undefined {
    let best: N | undefined;
    let node = this.root;
    while (node) {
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

  clear(): void {
    if (this.count === 0) return;
    this.root = undefined;
    this.count = 0;
    this.notify();
  }

  preOrder(): Generator<T> {
    return this.guard(this.visiting(preOrderNodes(this.root)));
  }

  inOrder(): Generator<T> {
    return this.guard(this.visiting(inOrderNodes(this.root)));
  }

  postOrder(): Generator<T> {
    return this.guard(this.visiting(postOrderNodes(this.root)));
  }

  levelOrder(): Generator<T> {
    return this.guard(this.visiting(levelOrderNodes(this.root)));
  }

  toArray(): T[] {
    return [...this];
  }

  [Symbol.iterator](): Iterator<T> {
    return this.inOrder();
  }

  // Counts one `visit` per node actually pulled by the consumer.
  private *visiting(nodes: Iterable<N>): Generator<T> {
    for (const node of nodes) {
      this.probe?.count('visit');
      yield node.value;
    }
  }
}
