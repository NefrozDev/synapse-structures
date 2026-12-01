// Internal: not exported from the package entry point.
import type { Observable } from './observable';

/**
 * Work a structure reports to an attached probe: a comparator call (`compare`), an AVL rotation
 * (`rotation`), a buffer reallocation (`resize`), or a node or vertex yielded or expanded by a
 * traversal or algorithm (`visit`). Public as a type through the metrics entry.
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
