import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { Observable } from '../core/observable';
import { PriorityQueue } from '../heap/priority-queue';
import { Stack } from '../linear/stack';
import { AVLTree } from '../tree/avl-tree';
import { instrument, type Instrumented, type MetricsRecorder } from './index';

/** A clock returning 0, step, 2*step… so every instrumented call lasts exactly `step` ms. */
function tickingClock(step = 10) {
  let t = 0;
  return vi.fn(() => {
    const value = t;
    t += step;
    return value;
  });
}

/** A clock whose successive (start, end) pairs produce the given call durations. */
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

class Secret extends Observable {
  #hits = 0;
  #limit = 1;
  readonly ownFn = (): string => 'own';

  hit(): number {
    return ++this.#hits;
  }
  get hits(): number {
    return this.#hits;
  }
  set limit(value: number) {
    this.#limit = value;
  }
  get limit(): number {
    return this.#limit;
  }
}

class Failing extends Observable {
  constructor(private readonly error: Error) {
    super();
  }
  fail(): never {
    throw this.error;
  }
}

describe('instrument', () => {
  it('records calls per method: 3 pushes and 1 pop', () => {
    const stack = instrument(new Stack<number>());
    stack.push(1);
    stack.push(2);
    stack.push(3);
    stack.pop();
    const { methods } = stack.metrics.report();
    expect(methods['push']?.calls).toBe(3);
    expect(methods['pop']?.calls).toBe(1);
    expect(Object.keys(methods)).toEqual(['push', 'pop']);
  });

  it('behaves exactly like the bare structure', () => {
    const bare = new Stack<number>();
    const stack = instrument(new Stack<number>());
    for (const s of [bare, stack]) {
      s.push(1);
      s.push(2);
      s.push(3);
    }
    expect(stack.pop()).toBe(bare.pop());
    expect(stack.peek()).toBe(bare.peek());
    expect(stack.peek()).toBe(2);
    expect(stack.size).toBe(bare.size);
    expect(stack.size).toBe(2);
    expect(stack.toArray()).toEqual(bare.toArray());
    expect(stack.isEmpty()).toBe(false);
  });

  it('keeps the prototype chain: instanceof still holds', () => {
    const stack = instrument(new Stack<number>());
    expect(stack).toBeInstanceOf(Stack);
    expect(stack).toBeInstanceOf(Observable);
  });

  it('gives exact timings with an injected clock, reading it twice per call only', () => {
    const now = tickingClock(10);
    const stack = instrument(new Stack<number>(), { now });
    stack.push(1);
    stack.push(2);
    stack.push(3);
    expect(stack.size).toBe(3);
    expect(stack.metrics).toBeDefined();
    expect(stack.metrics.report().methods['push']).toEqual({
      calls: 3,
      totalMs: 30,
      avgMs: 10,
      p95Ms: 10,
    });
    expect(now).toHaveBeenCalledTimes(6);
  });

  it('computes p95 with the nearest-rank method over varying durations', () => {
    const durations = Array.from({ length: 20 }, (_, i) => 20 - i);
    const stack = instrument(new Stack<number>(), {
      now: clockFromDurations(durations),
    });
    for (let i = 0; i < 20; i++) stack.push(i);
    expect(stack.metrics.report().methods['push']).toEqual({
      calls: 20,
      totalMs: 210,
      avgMs: 10.5,
      p95Ms: 19,
    });
  });

  it('uses performance.now by default', () => {
    const spy = vi.spyOn(performance, 'now');
    try {
      const stack = instrument(new Stack<number>());
      stack.push(1);
      expect(spy).toHaveBeenCalledTimes(2);
      const push = stack.metrics.report().methods['push'];
      expect(push?.totalMs).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(push?.totalMs)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('records probe counters: AVL rotations and comparisons', () => {
    const tree = instrument(new AVLTree<number>());
    tree.add(1);
    tree.add(2);
    tree.add(3);
    const { counters } = tree.metrics.report();
    expect(counters.rotation).toBeGreaterThanOrEqual(1);
    expect(counters.compare).toBeGreaterThan(0);
    expect(counters.resize).toBe(0);
    // add(1) starts an empty tree; add(2) expands 1; add(3) expands 1 then 2.
    expect(counters.visit).toBe(3);
  });

  it('always reports all four counters, even for a structure that emits nothing', () => {
    const stack = instrument(new Stack<number>());
    stack.push(1);
    expect(stack.metrics.report().counters).toEqual({
      compare: 0,
      rotation: 0,
      resize: 0,
      visit: 0,
    });
  });

  it('collects counters from composed structures (PriorityQueue forwards to its heap)', () => {
    const queue = instrument(new PriorityQueue<number>());
    [5, 3, 8, 1].forEach((v) => queue.enqueue(v));
    expect(queue.dequeue()).toBe(1);
    expect(queue.metrics.report().counters.compare).toBeGreaterThan(0);
  });

  it('reset() zeroes methods and counters, then records afresh', () => {
    const tree = instrument(new AVLTree<number>(), { now: tickingClock(5) });
    [1, 2, 3].forEach((v) => tree.add(v));
    tree.metrics.reset();
    expect(tree.metrics.report()).toEqual({
      methods: {},
      counters: { compare: 0, rotation: 0, resize: 0, visit: 0 },
    });

    tree.has(2);
    const report = tree.metrics.report();
    expect(report.methods).toEqual({
      has: { calls: 1, totalMs: 5, avgMs: 5, p95Ms: 5 },
    });
    expect(report.counters.compare).toBeGreaterThan(0);
    expect(report.counters.rotation).toBe(0);
  });

  it('records a call that throws, then rethrows the very same error', () => {
    const error = new Error('boom');
    const failing = instrument(new Failing(error), { now: tickingClock(10) });
    let caught: unknown;
    try {
      failing.fail();
    } catch (e) {
      caught = e;
    }
    expect(caught).toBe(error);
    expect(failing.metrics.report().methods['fail']).toEqual({
      calls: 1,
      totalMs: 10,
      avgMs: 10,
      p95Ms: 10,
    });
  });

  it('attaches a probe to the instrumented structure only, never to an uninstrumented twin', () => {
    const twin = new AVLTree<number>();
    const target = new AVLTree<number>();
    const tree = instrument(target);
    tree.add(1);
    twin.add(1);
    expect(probeOf(target)).toBeDefined();
    expect(probeOf(twin)).toBeUndefined();
  });

  it('runs methods, getters and setters on the real target, so #private fields work', () => {
    const secret = instrument(new Secret());
    expect(secret.hit()).toBe(1);
    expect(secret.hit()).toBe(2);
    expect(secret.hits).toBe(2);
    secret.limit = 7;
    expect(secret.limit).toBe(7);
    // Getters and setters pass through and are not recorded as methods.
    expect(Object.keys(secret.metrics.report().methods)).toEqual(['hit']);
  });

  it('binds detached methods to the target and returns a stable wrapper per method', () => {
    const stack = instrument(new Stack<number>());
    expect(stack.push).toBe(stack.push);
    const { push } = stack;
    push(4);
    expect(stack.peek()).toBe(4);
    expect(stack.metrics.report().methods['push']?.calls).toBe(1);
  });

  it('wraps own function-valued properties and follows their reassignment', () => {
    const secret = instrument(new Secret());
    expect(secret.ownFn()).toBe('own');
    (secret as unknown as { ownFn: () => string }).ownFn = () => 'replaced';
    expect(secret.ownFn()).toBe('replaced');
    expect(secret.metrics.report().methods['ownFn']?.calls).toBe(2);
  });

  it('does not wrap constructor nor Object.prototype methods', () => {
    const stack = instrument(new Stack<number>());
    expect(stack.constructor).toBe(Stack);
    // eslint-disable-next-line @typescript-eslint/no-base-to-string -- the default format is the point
    expect(stack.toString()).toBe('[object Object]');
    // Unwrapped, so `this` is the proxy itself rather than the target.
    expect(stack.valueOf()).toBe(stack);
    expect(stack.metrics.report().methods).toEqual({});
  });

  it('counts calls to Symbol.iterator and generator methods (time covers creation only)', () => {
    const tree = instrument(AVLTree.from([2, 1, 3]));
    expect([...tree]).toEqual([1, 2, 3]);
    expect([...tree.inOrder()]).toEqual([1, 2, 3]);
    const { methods } = tree.metrics.report();
    expect(methods['Symbol(Symbol.iterator)']?.calls).toBe(1);
    expect(methods['inOrder']?.calls).toBe(1);
  });

  it('keeps fail-fast iteration working through the proxy', () => {
    const tree = instrument(AVLTree.from([1, 2, 3]));
    const iterator = tree.inOrder();
    iterator.next();
    tree.add(4);
    expect(() => iterator.next()).toThrow(ConcurrentModificationError);
  });

  it('notifies subscribers of changes made through the proxy', () => {
    const stack = instrument(new Stack<number>());
    const listener = vi.fn();
    const unsubscribe = stack.subscribe(listener);
    stack.push(1);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    stack.push(2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(stack.metrics.report().methods['subscribe']?.calls).toBe(1);
  });

  it('records only calls made through the proxy, not internal calls between methods', () => {
    const stack = instrument(new Stack<number>());
    stack.push(1);
    stack.toArray(); // iterates `this` internally
    const { methods } = stack.metrics.report();
    expect(methods['toArray']?.calls).toBe(1);
    expect(methods['Symbol(Symbol.iterator)']).toBeUndefined();
  });

  it('instrumenting twice targets the real structure and replaces the probe', () => {
    const target = new AVLTree<number>();
    const first = instrument(target);
    const second = instrument(first);
    second.add(1);
    second.add(2);
    second.add(3);
    expect(second.metrics.report().counters.rotation).toBe(1);
    expect(second.metrics.report().methods['add']?.calls).toBe(3);
    expect(first.metrics.report().counters).toEqual({
      compare: 0,
      rotation: 0,
      resize: 0,
      visit: 0,
    });
    expect(first.metrics.report().methods).toEqual({});
    expect(target.size).toBe(3);
  });

  it('keeps the structure type and adds a read-only metrics recorder', () => {
    const stack = instrument(new Stack<number>());
    expectTypeOf(stack).toEqualTypeOf<Instrumented<Stack<number>>>();
    expectTypeOf(stack.metrics).toEqualTypeOf<MetricsRecorder>();
    expectTypeOf(stack.push).parameters.toEqualTypeOf<[number]>();
    // Type-level assertions only: never executed.
    const typeOnly = (): void => {
      // @ts-expect-error metrics is read-only
      stack.metrics = instrument(new Stack<number>()).metrics;
      // @ts-expect-error only Observable structures can be instrumented
      instrument({ push: () => undefined });
    };
    expect(typeOnly).toBeTypeOf('function');
  });
});
