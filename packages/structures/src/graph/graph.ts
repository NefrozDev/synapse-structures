import type { Collection } from '../core/collection';
import { sameValueZero } from '../core/equality';
import { GraphError } from '../core/errors';
import { Observable } from '../core/observable';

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
 * and counted once. Probe: `visit` is counted once per vertex yielded by `dfs`/`bfs`.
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
  readonly directed: boolean;

  constructor(options: GraphOptions = {}) {
    super();
    this.directed = options.directed ?? false;
  }

  get vertexCount(): number {
    return this.adjacency.size;
  }

  get edgeCount(): number {
    return this.edges_;
  }

  get size(): number {
    return this.adjacency.size;
  }

  isEmpty(): boolean {
    return this.adjacency.size === 0;
  }

  /** Adds an isolated vertex. Returns `false` (no notification) when already present. */
  addVertex(k: K): boolean {
    if (!this.insertVertex(k)) return false;
    this.notify();
    return true;
  }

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

  clear(): void {
    if (this.adjacency.size === 0) return;
    this.adjacency.clear();
    this.incoming.clear();
    this.edges_ = 0;
    this.notify();
  }

  toArray(): K[] {
    return [...this.adjacency.keys()];
  }

  [Symbol.iterator](): Iterator<K> {
    return this.vertices();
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
