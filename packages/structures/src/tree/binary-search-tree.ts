import type { ComparatorArgs } from '../core/compare';
import { BinaryTreeBase } from './binary-tree-base';
import { treeHeight } from './traversals';
import type { TreeNode } from './tree-node';

/**
 * Unbalanced binary search tree used as a sorted set (equal elements are rejected).
 * Every operation is iterative, so a fully degenerate tree cannot overflow the call stack
 * (it is merely O(n) per operation).
 */
export class BinarySearchTree<T> extends BinaryTreeBase<T, TreeNode<T>> {
  /**
   * Creates an empty tree.
   *
   * @param compare - Total order on elements. Optional only for number and string elements, which `defaultCompare` orders.
   */
  constructor(...compare: ComparatorArgs<T>) {
    super(compare[0]);
  }

  /**
   * Builds a tree by adding `source` in order. No notification.
   *
   * @param source - Elements to add; duplicates per the comparator are skipped.
   * @param compare - As in the constructor.
   */
  static from<T>(
    source: Iterable<T>,
    ...compare: ComparatorArgs<T>
  ): BinarySearchTree<T> {
    const tree = new BinarySearchTree<T>(...compare);
    for (const value of source) tree.insert(value);
    return tree;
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
      this.probe?.count('visit');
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
      this.probe?.count('visit');
      while (succ.left) {
        succParent = succ;
        succ = succ.left;
        this.probe?.count('visit');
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

  /** Number of nodes on the longest root-to-leaf path. O(n): computed by walking the tree. */
  height(): number {
    return treeHeight(this.root);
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
      this.probe?.count('visit');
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
}
