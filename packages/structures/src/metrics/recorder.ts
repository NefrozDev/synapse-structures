import type { Probe, ProbeEvent } from '../core/probe';
import { createRng } from './rng';

/**
 * Timing statistics for one method, in milliseconds.
 *
 * Timings are indicative only (JavaScript timers are noisy); probe counters are the reliable basis
 * for comparing structures.
 */
export interface MethodStats {
  /** Number of calls, including calls that threw. */
  calls: number;
  /** Sum of all call durations. */
  totalMs: number;
  /** `totalMs / calls`. */
  avgMs: number;
  /** 95th percentile (nearest rank) over a uniform sample of at most 1 024 calls. */
  p95Ms: number;
}

/**
 * Snapshot returned by {@link MetricsRecorder.report}: a plain, deep-copied object.
 *
 * `methods` only lists methods called at least once. `counters` always holds every probe event.
 * Counters are reliable; timings are indicative.
 */
export interface MetricsReport {
  /** Timing statistics per method name. */
  methods: Record<string, MethodStats>;
  /** Total probe events counted since creation or the last `reset()`. */
  counters: Record<ProbeEvent, number>;
}

/** Collects method timings and probe counters for one instrumented structure. */
export interface MetricsRecorder {
  /** Returns a deep-copied snapshot; mutating it never affects the recorder. */
  report(): MetricsReport;
  /** Zeroes every counter and forgets every method. */
  reset(): void;
}

/** Maximum number of duration samples kept per method for p95. */
export const RESERVOIR_SIZE = 1024;
// Fixed so that p95 is reproducible for a given sequence of durations.
const RESERVOIR_SEED = 0x5eed;

/** Every probe event, in report and table order. */
export const PROBE_EVENTS: readonly ProbeEvent[] = [
  'compare',
  'rotation',
  'resize',
  'visit',
];

/** A fresh counters object with every probe event at 0. */
export function emptyCounters(): Record<ProbeEvent, number> {
  const counters = {} as Record<ProbeEvent, number>;
  for (const event of PROBE_EVENTS) counters[event] = 0;
  return counters;
}

/** A probe that adds each event to `counters`. */
export function countingProbe(counters: Record<ProbeEvent, number>): Probe {
  return {
    count(event, n = 1) {
      counters[event] += n;
    },
  };
}

/** Reads the platform's high-resolution clock at call time (typed locally: lib is ES-only). */
export function systemNow(): number {
  return (
    globalThis as unknown as { performance: { now(): number } }
  ).performance.now();
}

/** Bounded uniform sample of a stream of numbers (Vitter's algorithm R). */
export class Reservoir {
  private readonly samples: number[] = [];
  private seen = 0;

  constructor(
    private readonly capacity = RESERVOIR_SIZE,
    private readonly random: () => number = createRng(RESERVOIR_SEED),
  ) {}

  get values(): readonly number[] {
    return this.samples;
  }

  add(value: number): void {
    this.seen++;
    if (this.samples.length < this.capacity) {
      this.samples.push(value);
      return;
    }
    // Each of the `seen` values so far ends up in the sample with probability capacity / seen.
    const slot = Math.floor(this.random() * this.seen);
    if (slot < this.capacity) this.samples[slot] = value;
  }

  /** Nearest-rank percentile (`p` in 0..100); 0 when empty. */
  percentile(p: number): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
    return sorted[rank - 1] as number;
  }
}

interface MethodEntry {
  calls: number;
  totalMs: number;
  samples: Reservoir;
}

/** Internal recorder behind `Instrumented.metrics`: aggregates durations and probe counters. */
export class Recorder implements MetricsRecorder {
  private readonly counters = emptyCounters();
  private readonly methods = new Map<string, MethodEntry>();
  readonly probe: Probe = countingProbe(this.counters);

  record(method: string, ms: number): void {
    let entry = this.methods.get(method);
    if (entry === undefined) {
      entry = { calls: 0, totalMs: 0, samples: new Reservoir() };
      this.methods.set(method, entry);
    }
    entry.calls++;
    entry.totalMs += ms;
    entry.samples.add(ms);
  }

  report(): MetricsReport {
    // Object.fromEntries defines own properties, so a method named `__proto__` stays harmless.
    const methods = Object.fromEntries(
      [...this.methods].map(
        ([name, { calls, totalMs, samples }]): [string, MethodStats] => [
          name,
          {
            calls,
            totalMs,
            avgMs: totalMs / calls,
            p95Ms: samples.percentile(95),
          },
        ],
      ),
    );
    return { methods, counters: { ...this.counters } };
  }

  reset(): void {
    // Zeroed in place: the attached probe keeps a reference to this object.
    Object.assign(this.counters, emptyCounters());
    this.methods.clear();
  }
}
