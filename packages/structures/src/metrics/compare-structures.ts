import type { Observable } from '../core/observable';
import { attachProbe, type ProbeEvent } from '../core/probe';
import {
  countingProbe,
  emptyCounters,
  PROBE_EVENTS,
  systemNow,
} from './recorder';
import { createRng } from './rng';

/** A task to measure on each candidate structure of {@link compareStructures}. */
export interface Workload<S> {
  /** Label identifying the workload. */
  name: string;
  /**
   * Runs the task on a fresh structure. Draw randomness from `rng` only, so that every candidate
   * and every run sees the same sequence.
   */
  run(structure: S, rng: () => number): void;
}

/**
 * Outcome for one candidate. `counters` are reliable and reproducible for a given seed;
 * `medianMs` is indicative only.
 */
export interface ComparisonResult {
  /** Key of the candidate factory in the `candidates` record. */
  candidate: string;
  /** Median duration of the measured runs (warm-up runs excluded). */
  medianMs: number;
  /** Probe counters of the last measured run (deterministic for a given seed). */
  counters: Record<ProbeEvent, number>;
}

const HEADERS = ['candidate', 'median ms', ...PROBE_EVENTS];

/**
 * Runs the same workload on every candidate and reports, per candidate, the median time and the
 * probe counters, to see which structure suits the task.
 *
 * Counters are the reliable basis for comparison; timings are indicative (JavaScript timers are
 * noisy).
 *
 * For each candidate, in the order of `candidates`' keys, each warm-up and measured run gets a new
 * structure from the factory and a new `createRng(seed)`. Only `workload.run` is timed and
 * counted: the factory call is not. Factories should return a new structure on each call: the
 * probe is detached after each run (even if it throws), which also clears any earlier probe.
 *
 * @param options.runs - Measured runs per candidate, an integer >= 1. Defaults to 5.
 * @param options.warmup - Unmeasured runs before them, an integer >= 0. Defaults to 1.
 * @param options.seed - Seed given to `createRng` for every run. Defaults to 42.
 * @param options.now - Clock in milliseconds. Defaults to `performance.now`.
 * @throws RangeError when `runs` or `warmup` is out of range.
 */
export function compareStructures<S extends Observable>(
  workload: Workload<S>,
  candidates: Record<string, () => S>,
  options: {
    runs?: number;
    warmup?: number;
    seed?: number;
    now?: () => number;
  } = {},
): {
  /** One result per candidate, in the order of the `candidates` keys. */
  results: ComparisonResult[];
  /** Formats `results` as a plain-text table: candidate, median ms, then one column per probe event. */
  toTable(): string;
} {
  const { runs = 5, warmup = 1, seed = 42, now = systemNow } = options;
  if (!Number.isInteger(runs) || runs < 1) {
    throw new RangeError(`runs must be an integer >= 1, got ${runs}`);
  }
  if (!Number.isInteger(warmup) || warmup < 0) {
    throw new RangeError(`warmup must be an integer >= 0, got ${warmup}`);
  }

  const results = Object.entries(candidates).map(
    ([candidate, factory]): ComparisonResult => {
      const durations: number[] = [];
      let counters = emptyCounters();
      for (let i = 0; i < warmup + runs; i++) {
        const runCounters = emptyCounters();
        const elapsed = measure(
          workload,
          factory(),
          runCounters,
          createRng(seed),
          now,
        );
        if (i >= warmup) {
          durations.push(elapsed);
          counters = runCounters;
        }
      }
      return { candidate, medianMs: median(durations), counters };
    },
  );
  return { results, toTable: () => formatTable(results) };
}

function measure<S extends Observable>(
  workload: Workload<S>,
  structure: S,
  counters: Record<ProbeEvent, number>,
  rng: () => number,
  now: () => number,
): number {
  attachProbe(structure, countingProbe(counters));
  try {
    const start = now();
    workload.run(structure, rng);
    return now() - start;
  } finally {
    // The factory may hand out a shared instance: never leave a probe behind.
    attachProbe(structure, undefined);
  }
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function formatTable(results: readonly ComparisonResult[]): string {
  const rows = results.map((r) => [
    r.candidate,
    r.medianMs.toFixed(3),
    ...PROBE_EVENTS.map((event) => String(r.counters[event])),
  ]);
  const widths = HEADERS.map((header, col) =>
    Math.max(header.length, ...rows.map((row) => (row[col] as string).length)),
  );
  // Text left-aligned, numbers right-aligned.
  const line = (cells: readonly string[]): string =>
    cells
      .map((cell, col) =>
        col === 0
          ? cell.padEnd(widths[col] as number)
          : cell.padStart(widths[col] as number),
      )
      .join(' | ');
  const separator = widths.map((width) => '-'.repeat(width)).join('-+-');
  return [line(HEADERS), separator, ...rows.map(line)].join('\n');
}
