import type { Collection } from '../core/collection';
import { defaultCompare, type Comparator } from '../core/compare';
import { Observable } from '../core/observable';
import {
  inOrderNodes,
  levelOrderNodes,
  postOrderNodes,
  preOrderNodes,
  treeHeight,
} from './traversals';
import type { TreeNode } from './tree-node';

/**
 * Unbalanced binary search tree used as a sorted set (equal elements are rejected).
 * Every operation is iterative, so a fully degenerate tree cannot overflow the call stack
 * (it is merely O(n) per operation).
 */
export class BinarySearchTree<T> extends Observable implements Collection<T> {
  private root: TreeNode<T> | undefined;
  private count = 0;

  constructor(private readonly compare: Comparator<T> = defaultCompare as Comparator<T>) {
    super();
  }

  static from<T>(source: Iterable<T>, compare?: Comparator<T>): BinarySearchTree<T> {
    const tree = new BinarySearchTree<T>(compare);
    for (const value of source) tree.insert(value);
    return tree;
  }

  get size(): number {
    return this.count;
  }

  isEmpty(): boolean {
    return this.count === 0;
  }

  /** Returns `false` (and does not notify) when an equal element already exists. */
  add(value: T): boolean {
    if (!this.insert(value)) return false;
    this.notify();
    return true;
  }

  /** Removes `value`; returns `false` (and does not notify) when absent. */
  delete(value: T): boolean {
    let parent: TreeNode<T> | undefined;
    let node = this.root;
    let side: 'left' | 'right' = 'left';
    while (node) {
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) break;
      parent = node;
      side = c < 0 ? 'left' : 'right';
      node = c < 0 ? node.left : node.right;
    }
    if (!node) return false;

    if (node.left && node.right) {
      // Two children: copy the in-order successor's value here, then unlink the successor instead.
      let succParent = node;
      let succ = node.right;
      while (succ.left) {
        succParent = succ;
        succ = succ.left;
      }
      node.value = succ.value;
      if (succParent === node) node.right = succ.right;
      else succParent.left = succ.right;
    } else {
      const child = node.left ?? node.right;
      if (!parent) this.root = child;
      else parent[side] = child;
    }
    this.count--;
    this.notify();
    return true;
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
    let best: TreeNode<T> | undefined;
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
    let best: TreeNode<T> | undefined;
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
  height(): number {
    return treeHeight(this.root);
  }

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

  private insert(value: T): boolean {
    const fresh: TreeNode<T> = { value };
    if (!this.root) {
      this.root = fresh;
      this.count++;
      return true;
    }
    let node = this.root;
    for (;;) {
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) return false;
      const next = c < 0 ? node.left : node.right;
      if (!next) {
        if (c < 0) node.left = fresh;
        else node.right = fresh;
        this.count++;
        return true;
      }
      node = next;
    }
  }

  // Counts one `visit` per node actually pulled by the consumer.
  private *visiting(nodes: Iterable<TreeNode<T>>): Generator<T> {
    for (const node of nodes) {
      this.probe?.count('visit');
      yield node.value;
    }
  }
}
