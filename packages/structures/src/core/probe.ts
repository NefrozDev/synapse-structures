// Internal: not exported from the package entry point.
import type { Observable } from './observable';

export type ProbeEvent = 'compare' | 'rotation' | 'resize' | 'visit';

export interface Probe {
  count(event: ProbeEvent, n?: number): void;
}

export function attachProbe(target: Observable, probe: Probe | undefined): void {
  // `probe` is protected on Observable; this internal hook is the single place that writes it.
  (target as unknown as { probe: Probe | undefined }).probe = probe;
}
