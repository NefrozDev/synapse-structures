import type { Collection } from '../core/collection';
import { sameValueZero } from '../core/equality';
import { GraphError } from '../core/errors';
import { Observable } from '../core/observable';
import * as algorithms from './algorithms';
import type { DijkstraResult } from './algorithms';

/** Options of {@link Graph}. */
export interface GraphOptions {
  /** Directed edges are one-way. Defaults to `false` (undirected). */
  readonly directed?: boolean;
}

/**
 * Adjacency-map graph. Vertices use `Map` semantics (SameValueZero), so two structurally
 * equal objects are two vertices. `E` is the edge payload (e.g. a weight); the default
 * `undefined` makes `addEdge(a, b)` take no payload.
 *
 * Undirected edges are stored in both directions but counted once; a self-loop is stored
 * and counted once. Probe (see `ProbeEvent`): `dfs`/`bfs` count one `visit` per vertex yielded and
 * the algorithms one per vertex expanded; `vertices()`, `edges()`, `neighbors()` and the default
 * iteration are plain iteration and count nothing.
 */
export class Graph<K, E = undefined>
  extends Observable
  implements Collection<K>
{
  // Insertion order of the outer map is vertex order; of an inner map, neighbor order.
  private readonly adjacency = new Map<K, Map<K, E>>();
  // Directed graphs only: predecessors of each vertex, so removeVertex is O(degree).
  private readonly incoming = new Map<K, Set<K>>();
  private edges_ = 0;
  /** Whether edges are one-way. */
  readonly directed: boolean;

  /**
   * Creates an empty graph.
   *
   * @param options - Set `directed: true` for one-way edges.
   */
  constructor(options: GraphOptions = {}) {
    super();
    this.directed = options.directed ?? false;
  }

  /** Number of vertices. */
  get vertexCount(): number {
    return this.adjacency.size;
  }

  /** Number of edges. An undirected edge counts once. */
  get edgeCount(): number {
    return this.edges_;
  }

  /** Number of vertices; same as `vertexCount`. */
  get size(): number {
    return this.adjacency.size;
  }

  /** Whether the graph has no vertex. */
  isEmpty(): boolean {
    return this.adjacency.size === 0;
  }

  /** Adds an isolated vertex. Returns `false` (no notification) when already present. */
  addVertex(k: K): boolean {
    if (!this.insertVertex(k)) return false;
    this.notify();
    return true;
  }

  /** Whether `k` is a vertex. O(1). */
  hasVertex(k: K): boolean {
    return this.adjacency.has(k);
  }

  /** Removes `k` and every edge touching it. Returns `false` (no notification) when unknown. */
  removeVertex(k: K): boolean {
    const out = this.adjacency.get(k);
    if (!out) return false;
    for (const to of out.keys()) {
      // A self-loop disappears with the vertex itself.
      if (sameValueZero(to, k)) continue;
      if (this.directed) this.incoming.get(to)?.delete(k);
      else this.adjacency.get(to)?.delete(k);
    }
    this.edges_ -= out.size;
    if (this.directed) {
      for (const from of this.incoming.get(k) ?? []) {
        if (sameValueZero(from, k)) continue; // self-loop already counted above
        this.adjacency.get(from)?.delete(k);
        this.edges_--;
      }
      this.incoming.delete(k);
    }
    this.adjacency.delete(k);
    this.notify();
    return true;
  }

  /**
   * Adds the edge `from -> to` (both directions when undirected), creating missing vertices.
   * An existing edge gets its data replaced; that notifies only if the data actually changed.
   * One notification per call at most.
   */
  addEdge(from: K, to: K, ...data: [E] extends [undefined] ? [] : [E]): void {
    const value = data[0] as E;
    const existing = this.adjacency.get(from);
    if (existing?.has(to)) {
      if (Object.is(existing.get(to), value)) return;
      this.link(from, to, value);
      this.notify();
      return;
    }
    this.insertVertex(from);
    this.insertVertex(to);
    this.link(from, to, value);
    this.edges_++;
    this.notify();
  }

  /** Whether the edge `from -> to` exists (either direction when undirected). O(1). */
  hasEdge(from: K, to: K): boolean {
    return this.adjacency.get(from)?.has(to) ?? false;
  }

  /** Edge data, or `undefined` when the edge (or a vertex) does not exist. */
  getEdge(from: K, to: K): E | undefined {
    return this.adjacency.get(from)?.get(to);
  }

  /** Removes the edge (both directions when undirected). Returns `false` when it did not exist. */
  removeEdge(from: K, to: K): boolean {
    const out = this.adjacency.get(from);
    if (!out?.delete(to)) return false;
    if (this.directed) this.incoming.get(to)?.delete(from);
    else this.adjacency.get(to)?.delete(from);
    this.edges_--;
    this.notify();
    return true;
  }

  /** Outgoing neighbors in insertion order. Throws `GraphError` eagerly for an unknown vertex. */
  neighbors(k: K): Generator<K> {
    return this.guard(this.requireVertex(k).keys());
  }

  /**
   * Lazily yields the vertices in insertion order. Throws {@link ConcurrentModificationError} if the graph changes meanwhile.
   */
  vertices(): Generator<K> {
    return this.guard(this.adjacency.keys());
  }

  /**
   * Yields `[from, to, data]`. Undirected edges appear once, oriented by the vertex that
   * was inserted first; self-loops appear once.
   */
  edges(): Generator<[K, K, E]> {
    return this.guard(this.edgeEntries());
  }

  /**
   * Iterative preorder DFS from `start`, neighbors in insertion order. Throws `GraphError`
   * eagerly for an unknown start vertex.
   */
  dfs(start: K): Generator<K> {
    this.requireVertex(start);
    return this.guard(this.dfsVertices(start));
  }

  /** Iterative BFS from `start`. Throws `GraphError` eagerly for an unknown start vertex. */
  bfs(start: K): Generator<K> {
    this.requireVertex(start);
    return this.guard(this.bfsVertices(start));
  }

  /** True when the graph has a cycle; an undirected self-loop counts, a parent edge does not. */
  hasCycle(): boolean {
    return algorithms.hasCycle(this.view());
  }

  /**
   * Kahn's algorithm; ties are resolved FIFO, seeded in vertex insertion order, so the result
   * is deterministic. Throws `GraphError` when the graph is undirected or cyclic.
   */
  topologicalSort(): K[] {
    return algorithms.topologicalSort(this.view());
  }

  /**
   * Components ordered by first vertex insertion order, each in BFS order from that vertex.
   * Directed graphs are weakly connected (edges treated as undirected).
   */
  connectedComponents(): K[][] {
    return algorithms.connectedComponents(this.view());
  }

  /** Fewest-edges path (BFS); `undefined` when unreachable. Throws `GraphError` on unknown vertices. */
  shortestPath(from: K, to: K): K[] | undefined {
    return algorithms.shortestPath(this.view(), from, to);
  }

  /**
   * Single-source shortest paths. `weight` maps edge data to a finite, non-negative number;
   * it may be omitted only when edge data are numbers, and must not mutate the graph. Throws
   * `GraphError` for an unknown `from` or an invalid weight; invalid weights are only detected
   * on edges reachable from `from`.
   */
  dijkstra(
    this: Graph<K, number>,
    from: K,
    weight?: (edge: number) => number,
  ): DijkstraResult<K>;
  dijkstra(from: K, weight: (edge: E) => number): DijkstraResult<K>;
  dijkstra(from: K, weight?: (edge: never) => number): DijkstraResult<K> {
    // Without a weight function the overloads guarantee E is a number.
    const toWeight = (weight ?? ((edge: number) => edge)) as (
      edge: E,
    ) => number;
    return algorithms.dijkstra(this.view(), from, toWeight);
  }

  /** Removes every vertex and edge. O(V). */
  clear(): void {
    if (this.adjacency.size === 0) return;
    this.adjacency.clear();
    this.incoming.clear();
    this.edges_ = 0;
    this.notify();
  }

  /** The vertices in insertion order. O(V). */
  toArray(): K[] {
    return [...this.adjacency.keys()];
  }

  /** Iterates over the vertices; same as `vertices()`. */
  [Symbol.iterator](): Iterator<K> {
    return this.vertices();
  }

  private view(): algorithms.GraphView<K, E> {
    return {
      adjacency: this.adjacency,
      directed: this.directed,
      probe: this.probe,
    };
  }

  private requireVertex(k: K): Map<K, E> {
    const out = this.adjacency.get(k);
    if (!out) throw new GraphError('Unknown vertex');
    return out;
  }

  /** Adds a vertex without notifying. Returns whether it was new. */
  private insertVertex(k: K): boolean {
    if (this.adjacency.has(k)) return false;
    this.adjacency.set(k, new Map());
    if (this.directed) this.incoming.set(k, new Set());
    return true;
  }

  /** Stores the edge data in every direction it lives in, without touching counters. */
  private link(from: K, to: K, value: E): void {
    (this.adjacency.get(from) as Map<K, E>).set(to, value);
    if (this.directed) this.incoming.get(to)?.add(from);
    else (this.adjacency.get(to) as Map<K, E>).set(from, value);
  }

  private *edgeEntries(): Generator<[K, K, E]> {
    // Undirected: skip an edge when its other endpoint was already processed.
    const done = new Set<K>();
    for (const [from, out] of this.adjacency) {
      for (const [to, data] of out) {
        if (this.directed || !done.has(to)) yield [from, to, data];
      }
      done.add(from);
    }
  }

  private *dfsVertices(start: K): Generator<K> {
    const visited = new Set<K>();
    const stack: K[] = [start];
    while (stack.length > 0) {
      const v = stack.pop() as K;
      if (visited.has(v)) continue;
      visited.add(v);
      this.probe?.count('visit');
      yield v;
      // Pushed in reverse so the first neighbor is popped first.
      const next = [...(this.adjacency.get(v) as Map<K, E>).keys()];
      for (let i = next.length - 1; i >= 0; i--) {
        const n = next[i] as K;
        if (!visited.has(n)) stack.push(n);
      }
    }
  }

  private *bfsVertices(start: K): Generator<K> {
    const visited = new Set<K>([start]);
    // Array + head index: O(1) dequeue without Array#shift.
    const queue: K[] = [start];
    for (let head = 0; head < queue.length; head++) {
      const v = queue[head] as K;
      this.probe?.count('visit');
      yield v;
      for (const n of (this.adjacency.get(v) as Map<K, E>).keys()) {
        if (visited.has(n)) continue;
        visited.add(n);
        queue.push(n);
      }
    }
  }
}

/**
 * Package-internal (not exported from the entry point): read-only view of the out-adjacency
 * for sibling modules such as graph algorithms. Does not guard against concurrent mutation.
 */
export function adjacencyOf<K, E>(
  graph: Graph<K, E>,
): ReadonlyMap<K, ReadonlyMap<K, E>> {
  return (graph as unknown as { adjacency: Map<K, Map<K, E>> }).adjacency;
}
