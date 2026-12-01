// Internal: not exported from the package entry point. Used by tests via `AVLTree.__checkInvariants()`.
import type { Comparator } from '../core/compare';
import type { AVLNode } from './avl-tree';
import { inOrderNodes, postOrderNodes } from './traversals';

const heightOf = <T>(node: AVLNode<T> | undefined): number => node?.height ?? 0;

/** Throws if balance factors, stored heights or BST ordering are wrong. Iterative like the tree. */
export function checkAvlInvariants<T>(
  root: AVLNode<T> | undefined,
  compare: Comparator<T>,
): void {
  // Post-order guarantees children are checked before their parent.
  for (const node of postOrderNodes(root)) {
    const left = heightOf(node.left);
    const right = heightOf(node.right);
    if (node.height !== 1 + Math.max(left, right)) {
      throw new Error(`Stale height ${node.height} at ${String(node.value)}`);
    }
    if (Math.abs(left - right) > 1) {
      throw new Error(
        `Unbalanced node ${String(node.value)}: balance factor ${left - right}`,
      );
    }
  }
  let previous: AVLNode<T> | undefined;
  for (const node of inOrderNodes(root)) {
    if (previous && compare(previous.value, node.value) >= 0) {
      throw new Error(
        `Ordering violated between ${String(previous.value)} and ${String(node.value)}`,
      );
    }
    previous = node;
  }
}
