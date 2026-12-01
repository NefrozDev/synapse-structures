/** Child links shared by every binary tree node shape; `N` is the concrete node type. */
export interface BinaryLinks<N> {
  left?: N | undefined;
  right?: N | undefined;
}

/** Minimal node. Richer nodes (e.g. AVL with a `height`) extend this and pass themselves as `N`. */
export interface TreeNode<T> extends BinaryLinks<TreeNode<T>> {
  value: T;
}
