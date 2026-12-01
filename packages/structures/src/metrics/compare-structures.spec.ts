import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { Observable } from '../core/observable';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { Stack } from '../linear/stack';
import { AVLTree } from '../tree/avl-tree';
import { BinarySearchTree } from '../tree/binary-search-tree';
import {
  compareStructures,
  createRng,
  type ComparisonResult,
  type Workload,
} from './index';
import { countingProbe, emptyCounters } from './recorder';

const ZERO = { compare: 0, rotation: 0, resize: 0, visit: 0 };

/** A clock whose successive (start, end) pairs produce the given run durations. */
function clockFromDurations(durations: readonly number[]): () => number {
  const readings: number[] = [];
  let t = 0;
  for (const d of durations) {
    readings.push(t, t + d);
    t += d;
  }
  return () => readings.shift() ?? Number.NaN;
}

function probeOf(structure: Observable): unknown {
  return (structure as unknown as { probe: unknown }).probe;
}

/** Emits a fixed set of probe events whenever `emit()` is called. */
class Emitter extends Observable {
  constructor(private readonly events: Partial<Record<ProbeEvent, number>>) {
    super();
  }
  emit(): void {
    for (const [event, n] of Object.entries(this.events) as [
      ProbeEvent,
      number,
    ][]) {
      this.probe?.count(event, n);
    }
  }
}

const emitAll: Workload<Emitter> = { name: 'emit', run: (s) => s.emit() };

type Tree = BinarySearchTree<number> | AVLTree<number>;

const ascendingInserts: Workload<Tree> = {
  name: 'ascending inserts',
  run(tree) {
    for (let i = 0; i < 50; i++) tree.add(i);
  },
};

describe('compareStructures', () => {
  it('returns one result per candidate, in insertion order', () => {
    const { results } = compareStructures(
      ascendingInserts,
      {
        bst: () => new BinarySearchTree<number>(),
        avl: () => new AVLTree<number>(),
      },
      { now: () => 0 },
    );
    expect(results.map((r) => r.candidate)).toEqual(['bst', 'avl']);
  });

  it('reports counters that tell structures apart on the same workload', () => {
    const { results } = compareStructures(ascendingInserts, {
      bst: () => new BinarySearchTree<number>(),
      avl: () => new AVLTree<number>(),
    });
    const [bst, avl] = results;
    expect(bst?.counters.rotation).toBe(0);
    expect(avl?.counters.rotation).toBeGreaterThan(0);
    // A degenerate BST compares against every node on the path; the AVL tree stays balanced.
    expect(bst?.counters.compare).toBeGreaterThan(
      avl?.counters.compare ?? Infinity,
    );
  });

  it('runs the workload runs + warmup times per candidate, each on a fresh structure', () => {
    const run = vi.fn<(s: Stack<number>, rng: () => number) => void>();
    const factory = vi.fn(() => new Stack<number>());
    compareStructures(
      { name: 'spy', run },
      { a: factory, b: factory },
      {
        runs: 3,
        warmup: 2,
        now: () => 0,
      },
    );
    expect(run).toHaveBeenCalledTimes(10);
    expect(factory).toHaveBeenCalledTimes(10);
    const structures = run.mock.calls.map(([s]) => s);
    expect(new Set(structures).size).toBe(10);
    factory.mock.results.forEach((result, i) =>
      expect(structures[i]).toBe(result.value),
    );
  });

  it('defaults to 5 measured runs and 1 warm-up, timed with performance.now', () => {
    const run = vi.fn();
    const spy = vi.spyOn(performance, 'now');
    try {
      const { results } = compareStructures(
        { name: 'spy', run },
        { a: () => new Stack() },
      );
      expect(run).toHaveBeenCalledTimes(6);
      expect(spy).toHaveBeenCalledTimes(12);
      expect(results[0]?.medianMs).toBeGreaterThanOrEqual(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('excludes warm-up runs from the median', () => {
    const { results } = compareStructures(
      emitAll,
      { e: () => new Emitter({}) },
      {
        runs: 3,
        warmup: 1,
        now: clockFromDurations([1000, 3, 1, 2]),
      },
    );
    expect(results[0]?.medianMs).toBe(2);
  });

  it('averages the two middle runs for an even number of runs', () => {
    const { results } = compareStructures(
      emitAll,
      { e: () => new Emitter({}) },
      {
        runs: 4,
        warmup: 1,
        now: clockFromDurations([1000, 4, 1, 3, 2]),
      },
    );
    expect(results[0]?.medianMs).toBe(2.5);
  });

  it('accepts warmup 0: every run is measured', () => {
    const run = vi.fn();
    const { results } = compareStructures(
      { name: 'spy', run },
      { a: () => new Stack() },
      {
        runs: 1,
        warmup: 0,
        now: clockFromDurations([7]),
      },
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(results[0]?.medianMs).toBe(7);
  });

  it('gives every run a fresh RNG with the same seed (42 by default)', () => {
    const seen: number[][] = [];
    const workload: Workload<Stack<number>> = {
      name: 'rng',
      run: (_, rng) => {
        seen.push([rng(), rng(), rng()]);
      },
    };
    compareStructures(
      workload,
      { a: () => new Stack(), b: () => new Stack() },
      { now: () => 0 },
    );
    const reference = createRng(42);
    const expected = [reference(), reference(), reference()];
    expect(seen).toHaveLength(12);
    for (const values of seen) expect(values).toEqual(expected);

    seen.length = 0;
    compareStructures(
      workload,
      { a: () => new Stack() },
      { seed: 7, runs: 1, warmup: 0 },
    );
    expect(seen[0]?.[0]).toBe(createRng(7)());
  });

  it('reports the counters of the last measured run', () => {
    let runIndex = 0;
    const growing: Workload<AVLTree<number>> = {
      name: 'growing',
      run(tree) {
        runIndex++;
        for (let i = 0; i < runIndex * 10; i++) tree.add(i);
      },
    };
    const { results } = compareStructures(
      growing,
      { avl: () => new AVLTree<number>() },
      {
        runs: 3,
        warmup: 1,
        now: () => 0,
      },
    );

    const expected = emptyCounters();
    const tree = new AVLTree<number>();
    attachProbe(tree, countingProbe(expected));
    for (let i = 0; i < 40; i++) tree.add(i);
    expect(results[0]?.counters).toEqual(expected);
    expect(expected.compare).toBeGreaterThan(0);
  });

  it('neither counts nor times the factory call', () => {
    const now = vi.fn(() => 0);
    const { results } = compareStructures(
      { name: 'noop', run: () => undefined },
      { avl: () => AVLTree.from([1, 2, 3]) },
      { runs: 2, warmup: 1, now },
    );
    expect(results[0]?.counters).toEqual(ZERO);
    expect(now).toHaveBeenCalledTimes(6);
  });

  it('gives each result its own counters object, with all four events', () => {
    const { results } = compareStructures(emitAll, {
      a: () => new Emitter({ visit: 2 }),
      b: () => new Emitter({ visit: 2 }),
    });
    expect(results[0]?.counters).toEqual({ ...ZERO, visit: 2 });
    expect(results[0]?.counters).not.toBe(results[1]?.counters);
  });

  it('detaches the probe after each run, even when the workload throws', () => {
    const shared = new Emitter({ compare: 1 });
    compareStructures(emitAll, { shared: () => shared }, { now: () => 0 });
    expect(probeOf(shared)).toBeUndefined();

    const error = new Error('workload failed');
    const throwing: Workload<Emitter> = {
      name: 'throws',
      run: () => {
        throw error;
      },
    };
    expect(() => compareStructures(throwing, { shared: () => shared })).toThrow(
      error,
    );
    expect(probeOf(shared)).toBeUndefined();
  });

  it.each<{ runs?: number; warmup?: number }>([
    { runs: 0 },
    { runs: -1 },
    { runs: 1.5 },
    { runs: Number.NaN },
    { runs: Infinity },
    { warmup: -1 },
    { warmup: 0.5 },
    { warmup: Number.NaN },
  ])('throws RangeError for %o without running anything', (options) => {
    const run = vi.fn();
    const factory = vi.fn(() => new Stack());
    expect(() =>
      compareStructures({ name: 'spy', run }, { a: factory }, options),
    ).toThrow(RangeError);
    expect(run).not.toHaveBeenCalled();
    expect(factory).not.toHaveBeenCalled();
  });

  it('returns no results for no candidates', () => {
    const report = compareStructures(emitAll, {});
    expect(report.results).toEqual([]);
    expect(report.toTable()).toBe(
      [
        'candidate | median ms | compare | rotation | resize | visit',
        '----------+-----------+---------+----------+--------+------',
      ].join('\n'),
    );
  });

  describe('toTable()', () => {
    it('renders an aligned table with ms to 3 decimals and every candidate', () => {
      const report = compareStructures(
        emitAll,
        {
          small: () => new Emitter({ compare: 3, rotation: 1, visit: 1234567 }),
          'a-much-longer-name': () => new Emitter({ compare: 42, resize: 2 }),
        },
        { runs: 1, warmup: 0, now: clockFromDurations([1.5, 12.3456]) },
      );
      const table = report.toTable();
      expect(table).toContain('small');
      expect(table).toContain('a-much-longer-name');
      expect(table).toBe(
        [
          'candidate          | median ms | compare | rotation | resize |   visit',
          '-------------------+-----------+---------+----------+--------+--------',
          'small              |     1.500 |       3 |        1 |      0 | 1234567',
          'a-much-longer-name |    12.346 |      42 |        0 |      2 |       0',
        ].join('\n'),
      );
    });
  });

  it('types results and ties the workload to the candidates', () => {
    const report = compareStructures(emitAll, { e: () => new Emitter({}) });
    expectTypeOf(report.results).toEqualTypeOf<ComparisonResult[]>();
    expectTypeOf(report.toTable).returns.toEqualTypeOf<string>();
    // Type-level assertion only: never executed.
    const typeOnly = (): void => {
      // @ts-expect-error a Stack candidate cannot run an Emitter workload
      compareStructures(emitAll, { s: () => new Stack<number>() });
    };
    expect(typeOnly).toBeTypeOf('function');
  });
});
