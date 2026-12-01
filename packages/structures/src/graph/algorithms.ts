import { sameValueZero } from '../core/equality';
import { GraphError } from '../core/errors';
import { attachProbe, type Probe } from '../core/probe';
import { PriorityQueue } from '../heap/priority-queue';

/** Result of {@link Graph.dijkstra}. */
export interface DijkstraResult<K> {
  /** Distance from the source; unreachable vertices are absent. The source maps to `0`. */
  readonly distances: ReadonlyMap<K, number>;
  /** Predecessor on a shortest path; the source and unreachable vertices are absent. */
  readonly previous: ReadonlyMap<K, K>;
  /**
   * Shortest path from the source to `to`, or `undefined` when unreachable. Computed from
   * internal state, so it is unaffected by mutation of the returned maps.
   */
  pathTo(to: K): K[] | undefined;
}

/** Read-only view of a graph, built by `Graph` for these package-internal algorithms. */
export interface GraphView<K, E> {
  readonly adjacency: ReadonlyMap<K, ReadonlyMap<K, E>>;
  readonly directed: boolean;
  readonly probe: Probe | undefined;
}

// All algorithms are iterative, never mutate the graph and never notify. Probe: `visit` is
// counted once per vertex expanded (entered, dequeued or settled).

function requireVertex<K, E>(g: GraphView<K, E>, k: K): void {
  if (!g.adjacency.has(k)) throw new GraphError('Unknown vertex');
}

export function hasCycle<K, E>(g: GraphView<K, E>): boolean {
  return g.directed ? hasDirectedCycle(g) : hasUndirectedCycle(g);
}

/** Iterative three-color DFS: a back edge to a gray (on-stack) vertex is a cycle. */
function hasDirectedCycle<K, E>(g: GraphView<K, E>): boolean {
  const gray = new Set<K>();
  const black = new Set<K>();
  for (const root of g.adjacency.keys()) {
    if (black.has(root)) continue;
    const stack: { v: K; it: Iterator<K> }[] = [];
    const enter = (v: K): void => {
      gray.add(v);
      g.probe?.count('visit');
      stack.push({ v, it: (g.adjacency.get(v) as ReadonlyMap<K, E>).keys() });
    };
    enter(root);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1] as { v: K; it: Iterator<K> };
      const next = frame.it.next();
      if (next.done) {
        gray.delete(frame.v);
        black.add(frame.v);
        stack.pop();
      } else if (gray.has(next.value)) {
        return true;
      } else if (!black.has(next.value)) {
        enter(next.value);
      }
    }
  }
  return false;
}

/**
 * Iterative DFS that skips the edge back to the DFS parent. Graph forbids parallel edges, so
 * skipping the parent is exact; a self-loop is a cycle.
 */
function hasUndirectedCycle<K, E>(g: GraphView<K, E>): boolean {
  const visited = new Set<K>();
  for (const root of g.adjacency.keys()) {
    if (visited.has(root)) continue;
    const stack: {
      v: K;
      parent: K | undefined;
      hasParent: boolean;
      it: Iterator<K>;
    }[] = [];
    const enter = (v: K, parent: K | undefined, hasParent: boolean): void => {
      visited.add(v);
      g.probe?.count('visit');
      stack.push({
        v,
        parent,
        hasParent,
        it: (g.adjacency.get(v) as ReadonlyMap<K, E>).keys(),
      });
    };
    enter(root, undefined, false);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1] as (typeof stack)[number];
      const next = frame.it.next();
      if (next.done) {
        stack.pop();
        continue;
      }
      const n = next.value;
      if (sameValueZero(n, frame.v)) return true;
      if (frame.hasParent && sameValueZero(n, frame.parent as K)) continue;
      if (visited.has(n)) return true;
      enter(n, frame.v, true);
    }
  }
  return false;
}

/**
 * Kahn's algorithm. Deterministic: vertices with no remaining predecessors are taken FIFO,
 * seeded in vertex insertion order. Throws `GraphError` for undirected or cyclic graphs.
 */
export function topologicalSort<K, E>(g: GraphView<K, E>): K[] {
  if (!g.directed)
    throw new GraphError('Cannot topologically sort an undirected graph');
  const inDegree = new Map<K, number>();
  for (const v of g.adjacency.keys()) inDegree.set(v, 0);
  for (const out of g.adjacency.values()) {
    for (const to of out.keys())
      inDegree.set(to, (inDegree.get(to) as number) + 1);
  }
  const order: K[] = [];
  for (const [v, d] of inDegree) if (d === 0) order.push(v);
  // `order` doubles as the queue: Array + head index avoids Array#shift.
  for (let head = 0; head < order.length; head++) {
    const v = order[head] as K;
    g.probe?.count('visit');
    for (const to of (g.adjacency.get(v) as ReadonlyMap<K, E>).keys()) {
      const d = (inDegree.get(to) as number) - 1;
      inDegree.set(to, d);
      if (d === 0) order.push(to);
    }
  }
  if (order.length !== g.adjacency.size)
    throw new GraphError('Graph has a cycle');
  return order;
}

/**
 * Components ordered by their first vertex in insertion order, each listed in BFS order from
 * that vertex. Directed graphs are treated as undirected (weakly connected): out-neighbors
 * are visited before in-neighbors.
 */
export function connectedComponents<K, E>(g: GraphView<K, E>): K[][] {
  let incoming: Map<K, K[]> | undefined;
  if (g.directed) {
    incoming = new Map();
    for (const [from, out] of g.adjacency) {
      for (const to of out.keys()) {
        const list = incoming.get(to);
        if (list) list.push(from);
        else incoming.set(to, [from]);
      }
    }
  }
  const seen = new Set<K>();
  const components: K[][] = [];
  for (const root of g.adjacency.keys()) {
    if (seen.has(root)) continue;
    seen.add(root);
    const queue: K[] = [root];
    for (let head = 0; head < queue.length; head++) {
      const v = queue[head] as K;
      g.probe?.count('visit');
      const neighbors = [
        ...(g.adjacency.get(v) as ReadonlyMap<K, E>).keys(),
        ...(incoming?.get(v) ?? []),
      ];
      for (const n of neighbors) {
        if (seen.has(n)) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    components.push(queue);
  }
  return components;
}

/** Fewest-edges path by BFS, `undefined` when unreachable. Throws `GraphError` on unknown endpoints. */
export function shortestPath<K, E>(
  g: GraphView<K, E>,
  from: K,
  to: K,
): K[] | undefined {
  requireVertex(g, from);
  requireVertex(g, to);
  if (sameValueZero(from, to)) return [from];
  const previous = new Map<K, K>();
  const seen = new Set<K>([from]);
  const queue: K[] = [from];
  for (let head = 0; head < queue.length; head++) {
    const v = queue[head] as K;
    g.probe?.count('visit');
    for (const n of (g.adjacency.get(v) as ReadonlyMap<K, E>).keys()) {
      if (seen.has(n)) continue;
      seen.add(n);
      previous.set(n, v);
      if (sameValueZero(n, to)) return buildPath(previous, from, to);
      queue.push(n);
    }
  }
  return undefined;
}

function buildPath<K>(previous: ReadonlyMap<K, K>, from: K, to: K): K[] {
  const path: K[] = [to];
  let current = to;
  while (!sameValueZero(current, from)) {
    current = previous.get(current) as K;
    path.push(current);
  }
  return path.reverse();
}

/**
 * Dijkstra with a binary-heap queue and lazy deletion (stale entries are skipped when popped).
 * Throws `GraphError` for an unknown source and for negative or non-finite weights; that
 * check only covers edges reachable from `from`. `weight` must not mutate the graph.
 */
export function dijkstra<K, E>(
  g: GraphView<K, E>,
  from: K,
  weight: (edge: E) => number,
): DijkstraResult<K> {
  requireVertex(g, from);
  const distances = new Map<K, number>([[from, 0]]);
  const previous = new Map<K, K>();
  const settled = new Set<K>();
  const queue = new PriorityQueue<readonly [K, number]>((a, b) => a[1] - b[1]);
  // The queue's comparator calls must reach the graph's probe.
  attachProbe(queue, g.probe);
  queue.enqueue([from, 0]);
  while (!queue.isEmpty()) {
    const [v, d] = queue.dequeue() as readonly [K, number];
    if (settled.has(v)) continue;
    settled.add(v);
    g.probe?.count('visit');
    for (const [to, edge] of g.adjacency.get(v) as ReadonlyMap<K, E>) {
      const w = weight(edge);
      if (!Number.isFinite(w) || w < 0) {
        throw new GraphError('Dijkstra requires finite, non-negative weights');
      }
      const candidate = d + w;
      const known = distances.get(to);
      if (known === undefined || candidate < known) {
        distances.set(to, candidate);
        previous.set(to, v);
        queue.enqueue([to, candidate]);
      }
    }
  }
  // The result exposes copies so callers cannot corrupt the maps pathTo relies on.
  return {
    distances: new Map(distances),
    previous: new Map(previous),
    pathTo: (to) =>
      distances.has(to) ? buildPath(previous, from, to) : undefined,
  };
}
