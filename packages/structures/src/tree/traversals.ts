import type { BinaryLinks } from './tree-node';

// All helpers are iterative (explicit stack/queue) so degenerate trees cannot overflow the call stack.
// They yield nodes, so callers can map to `value` and reuse them for any node shape.

export function* preOrderNodes<N extends BinaryLinks<N>>(
  root: N | undefined,
): Generator<N> {
  const stack: N[] = [];
  if (root) stack.push(root);
  while (stack.length > 0) {
    const node = stack.pop() as N;
    yield node;
    if (node.right) stack.push(node.right);
    if (node.left) stack.push(node.left);
  }
}

export function* inOrderNodes<N extends BinaryLinks<N>>(
  root: N | undefined,
): Generator<N> {
  const stack: N[] = [];
  let current = root;
  while (current || stack.length > 0) {
    while (current) {
      stack.push(current);
      current = current.left;
    }
    const node = stack.pop() as N;
    yield node;
    current = node.right;
  }
}

export function* postOrderNodes<N extends BinaryLinks<N>>(
  root: N | undefined,
): Generator<N> {
  const stack: N[] = [];
  let current = root;
  let lastVisited: N | undefined;
  while (current || stack.length > 0) {
    while (current) {
      stack.push(current);
      current = current.left;
    }
    const top = stack[stack.length - 1] as N;
    if (top.right && top.right !== lastVisited) {
      current = top.right;
    } else {
      stack.pop();
      lastVisited = top;
      yield top;
    }
  }
}

export function* levelOrderNodes<N extends BinaryLinks<N>>(
  root: N | undefined,
): Generator<N> {
  // Array + head index instead of shift(), which is O(n) per call.
  const queue: N[] = [];
  if (root) queue.push(root);
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head] as N;
    yield node;
    if (node.left) queue.push(node.left);
    if (node.right) queue.push(node.right);
  }
}

/** Number of nodes on the longest root-to-leaf path: 0 for an empty tree, 1 for a single node. */
export function treeHeight<N extends BinaryLinks<N>>(
  root: N | undefined,
): number {
  if (!root) return 0;
  let levels = 0;
  let level: N[] = [root];
  while (level.length > 0) {
    levels++;
    const next: N[] = [];
    for (const node of level) {
      if (node.left) next.push(node.left);
      if (node.right) next.push(node.right);
    }
    level = next;
  }
  return levels;
}
