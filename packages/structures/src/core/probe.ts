// Internal: not exported from the package entry point.
import type { Observable } from './observable';

/**
 * Work a structure reports to an attached probe. Public as a type through the metrics entry.
 *
 * - `compare`: one comparator call.
 * - `rotation`: one AVL rotation.
 * - `resize`: one buffer reallocation.
 * - `visit`: one node or vertex yielded by a traversal (tree orders, `Trie` iteration,
 *   `Graph#dfs`/`bfs`) or expanded by a search or algorithm, i.e. a node whose value, children or
 *   neighbors are examined (tree lookups and the descents of `add`/`delete`, trie and list walks,
 *   union-find parent chains, range-tree nodes, graph algorithms). Plain iteration in storage
 *   order does not count: sequences, heaps, `LRUCache`, and `Graph#vertices`/`edges`/`neighbors`.
 *
 * This is the single definition of the counters; every structure follows it.
 */
export type ProbeEvent = 'compare' | 'rotation' | 'resize' | 'visit';

export interface Probe {
  count(event: ProbeEvent, n?: number): void;
}

export function attachProbe(
  target: Observable,
  probe: Probe | undefined,
): void {
  // `probe` is protected on Observable; this internal hook is the single place that writes it.
  (target as unknown as { probe: Probe | undefined }).probe = probe;
}
