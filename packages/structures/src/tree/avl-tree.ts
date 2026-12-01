import type { ComparatorArgs } from '../core/compare';
import { checkAvlInvariants } from './avl-invariants';
import { BinaryTreeBase } from './binary-tree-base';
import type { BinaryLinks } from './tree-node';

/** AVL node: `height` counts nodes on the longest path down to a leaf (a leaf has height 1). */
export interface AVLNode<T> extends BinaryLinks<AVLNode<T>> {
  value: T;
  height: number;
}

const heightOf = <T>(node: AVLNode<T> | undefined): number => node?.height ?? 0;

const refresh = <T>(node: AVLNode<T>): void => {
  node.height = 1 + Math.max(heightOf(node.left), heightOf(node.right));
};

/**
 * Self-balancing binary search tree used as a sorted set (equal elements are rejected).
 * `add`, `delete` and searches are O(log n); `height()` is O(1). Insert and delete walk down
 * recording the path in an array, then rebalance bottom-up, so nothing recurses over user data.
 */
export class AVLTree<T> extends BinaryTreeBase<T, AVLNode<T>> {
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
  ): AVLTree<T> {
    const tree = new AVLTree<T>(...compare);
    for (const value of source) tree.add(value);
    return tree;
  }

  /** Returns `false` (and does not notify) when an equal element already exists. */
  add(value: T): boolean {
    const path: AVLNode<T>[] = [];
    let node = this.root;
    let goLeft = false;
    while (node) {
      this.probe?.count('visit');
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) return false;
      path.push(node);
      goLeft = c < 0;
      node = goLeft ? node.left : node.right;
    }
    const fresh: AVLNode<T> = { value, height: 1 };
    const parent = path[path.length - 1];
    if (!parent) this.root = fresh;
    else if (goLeft) parent.left = fresh;
    else parent.right = fresh;
    this.count++;
    this.rebalance(path);
    this.notify();
    return true;
  }

  /** Removes `value`; returns `false` (and does not notify) when absent. */
  delete(value: T): boolean {
    const path: AVLNode<T>[] = [];
    let node = this.root;
    while (node) {
      this.probe?.count('visit');
      const c = this.cmp(this.compare, value, node.value);
      if (c === 0) break;
      path.push(node);
      node = c < 0 ? node.left : node.right;
    }
    if (!node) return false;

    let removed = node;
    if (node.left && node.right) {
      // Two children: copy the in-order successor's value here, then unlink the successor instead.
      path.push(node);
      let succ = node.right;
      this.probe?.count('visit');
      while (succ.left) {
        path.push(succ);
        succ = succ.left;
        this.probe?.count('visit');
      }
      node.value = succ.value;
      removed = succ;
    }
    this.replaceChild(
      path[path.length - 1],
      removed,
      removed.left ?? removed.right,
    );
    this.count--;
    this.rebalance(path);
    this.notify();
    return true;
  }

  /** O(1): read from the root's stored height. */
  height(): number {
    return heightOf(this.root);
  }

  /** @internal Test hook: throws when AVL or BST invariants are violated. */
  __checkInvariants(): void {
    checkAvlInvariants(this.root, this.compare);
  }

  private replaceChild(
    parent: AVLNode<T> | undefined,
    old: AVLNode<T>,
    replacement: AVLNode<T> | undefined,
  ): void {
    if (!parent) this.root = replacement;
    else if (parent.left === old) parent.left = replacement;
    else parent.right = replacement;
  }

  /** Walks the recorded path bottom-up, refreshing heights and rotating where needed. */
  private rebalance(path: AVLNode<T>[]): void {
    for (let i = path.length - 1; i >= 0; i--) {
      const node = path[i] as AVLNode<T>;
      const before = node.height;
      const top = this.balance(node);
      if (top !== node) this.replaceChild(path[i - 1], node, top);
      // Same subtree root with the same height: ancestors are unaffected.
      else if (node.height === before) return;
    }
  }

  /** Restores balance at `node`; returns the node now at the top of that subtree. */
  private balance(node: AVLNode<T>): AVLNode<T> {
    refresh(node);
    const factor = heightOf(node.left) - heightOf(node.right);
    if (factor > 1) {
      const left = node.left as AVLNode<T>;
      // Left-right case: first turn the left child's right-heavy shape into left-left.
      if (heightOf(left.left) < heightOf(left.right))
        node.left = this.rotateLeft(left);
      return this.rotateRight(node);
    }
    if (factor < -1) {
      const right = node.right as AVLNode<T>;
      // Right-left case: mirror image.
      if (heightOf(right.right) < heightOf(right.left))
        node.right = this.rotateRight(right);
      return this.rotateLeft(node);
    }
    return node;
  }

  private rotateRight(node: AVLNode<T>): AVLNode<T> {
    this.probe?.count('rotation');
    const pivot = node.left as AVLNode<T>;
    node.left = pivot.right;
    pivot.right = node;
    refresh(node);
    refresh(pivot);
    return pivot;
  }

  private rotateLeft(node: AVLNode<T>): AVLNode<T> {
    this.probe?.count('rotation');
    const pivot = node.right as AVLNode<T>;
    node.right = pivot.left;
    pivot.left = node;
    refresh(node);
    refresh(pivot);
    return pivot;
  }
}
