import { describe, expect, it } from 'vitest';
import {
  countingProbe,
  emptyCounters,
  Recorder,
  Reservoir,
  RESERVOIR_SIZE,
} from './recorder';

const ZERO = { compare: 0, rotation: 0, resize: 0, visit: 0 };

describe('emptyCounters', () => {
  it('has every probe event set to 0, as a fresh object each call', () => {
    const a = emptyCounters();
    expect(a).toEqual(ZERO);
    a.compare = 5;
    expect(emptyCounters()).toEqual(ZERO);
  });
});

describe('countingProbe', () => {
  it('adds 1 by default and n when given, to the matching counter only', () => {
    const counters = emptyCounters();
    const probe = countingProbe(counters);
    probe.count('compare');
    probe.count('compare');
    probe.count('visit', 3);
    expect(counters).toEqual({ compare: 2, rotation: 0, resize: 0, visit: 3 });
  });
});

describe('Reservoir', () => {
  it('defaults to a capacity of 1024 samples', () => {
    expect(RESERVOIR_SIZE).toBe(1024);
    const reservoir = new Reservoir();
    for (let i = 0; i < 5000; i++) reservoir.add(i);
    expect(reservoir.values).toHaveLength(1024);
  });

  it('keeps every value while under capacity', () => {
    const reservoir = new Reservoir(4);
    reservoir.add(3);
    reservoir.add(1);
    expect(reservoir.values).toEqual([3, 1]);
  });

  it('replaces slot floor(random * seen) when it falls inside the reservoir (algorithm R)', () => {
    const replacing = new Reservoir(2, () => 0);
    [1, 2, 3].forEach((v) => replacing.add(v));
    expect(replacing.values).toEqual([3, 2]);

    // floor(0.99 * 3) = 2 is outside a capacity of 2: the third value is skipped.
    const skipping = new Reservoir(2, () => 0.99);
    [1, 2, 3].forEach((v) => skipping.add(v));
    expect(skipping.values).toEqual([1, 2]);
  });

  it('samples the whole stream: neither the first nor the last values dominate', () => {
    const firstHeavy = new Reservoir();
    for (let i = 0; i < RESERVOIR_SIZE; i++) firstHeavy.add(100);
    for (let i = 0; i < 100_000; i++) firstHeavy.add(1);
    expect(firstHeavy.percentile(95)).toBe(1);

    const lastHeavy = new Reservoir();
    for (let i = 0; i < 100_000; i++) lastHeavy.add(1);
    for (let i = 0; i < RESERVOIR_SIZE; i++) lastHeavy.add(100);
    expect(lastHeavy.percentile(95)).toBe(1);
  });

  it('is deterministic with the default internal RNG', () => {
    const a = new Reservoir();
    const b = new Reservoir();
    for (let i = 0; i < 5000; i++) {
      a.add(i);
      b.add(i);
    }
    expect(a.values).toEqual(b.values);
  });

  it('computes percentiles with the nearest-rank method', () => {
    const reservoir = new Reservoir();
    // Insertion order must not matter: the percentile sorts a copy.
    for (let i = 20; i >= 1; i--) reservoir.add(i);
    expect(reservoir.percentile(95)).toBe(19); // rank ceil(0.95 * 20) = 19
    expect(reservoir.percentile(50)).toBe(10);
    expect(reservoir.percentile(100)).toBe(20);
    expect(reservoir.values[0]).toBe(20);
  });

  it('returns the single sample, and 0 when empty', () => {
    const reservoir = new Reservoir();
    expect(reservoir.percentile(95)).toBe(0);
    reservoir.add(7);
    expect(reservoir.percentile(95)).toBe(7);
  });

  it('sorts numerically, not lexicographically', () => {
    const reservoir = new Reservoir();
    [9, 10, 100, 2].forEach((v) => reservoir.add(v));
    expect(reservoir.percentile(100)).toBe(100);
    expect(reservoir.percentile(25)).toBe(2);
  });
});

describe('Recorder', () => {
  it('starts empty, with all four counters at 0', () => {
    expect(new Recorder().report()).toEqual({ methods: {}, counters: ZERO });
  });

  it('counts probe events through its probe', () => {
    const recorder = new Recorder();
    recorder.probe.count('rotation');
    recorder.probe.count('resize', 2);
    expect(recorder.report().counters).toEqual({
      compare: 0,
      rotation: 1,
      resize: 2,
      visit: 0,
    });
  });

  it('aggregates calls, total, average and p95 per method', () => {
    const recorder = new Recorder();
    recorder.record('push', 10);
    recorder.record('push', 20);
    recorder.record('push', 30);
    recorder.record('pop', 4);
    expect(recorder.report().methods).toEqual({
      push: { calls: 3, totalMs: 60, avgMs: 20, p95Ms: 30 },
      pop: { calls: 1, totalMs: 4, avgMs: 4, p95Ms: 4 },
    });
  });

  it('returns a deep copy: mutating a report does not affect the recorder', () => {
    const recorder = new Recorder();
    recorder.record('push', 1);
    recorder.probe.count('compare');
    const first = recorder.report();
    (first.methods['push'] as { calls: number }).calls = 99;
    first.counters.compare = 99;
    const second = recorder.report();
    expect(second).not.toBe(first);
    expect(second.methods['push']).toEqual({
      calls: 1,
      totalMs: 1,
      avgMs: 1,
      p95Ms: 1,
    });
    expect(second.counters.compare).toBe(1);
  });

  it('stores any method name as an own property of a plain object', () => {
    const recorder = new Recorder();
    recorder.record('__proto__', 1);
    const { methods } = recorder.report();
    expect(Object.getPrototypeOf(methods)).toBe(Object.prototype);
    expect(Object.hasOwn(methods, '__proto__')).toBe(true);
  });

  it('reset() zeroes counters and methods, and recording starts over', () => {
    const recorder = new Recorder();
    recorder.record('push', 5);
    recorder.probe.count('visit', 4);
    recorder.reset();
    expect(recorder.report()).toEqual({ methods: {}, counters: ZERO });

    recorder.record('push', 2);
    recorder.probe.count('visit');
    expect(recorder.report()).toEqual({
      methods: { push: { calls: 1, totalMs: 2, avgMs: 2, p95Ms: 2 } },
      counters: { compare: 0, rotation: 0, resize: 0, visit: 1 },
    });
  });
});
