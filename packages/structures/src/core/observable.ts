import type { Comparator } from './compare';
import { ConcurrentModificationError } from './errors';
import type { Probe } from './probe';

/** Callback registered with {@link Observable.subscribe}; called once after each mutation. */
export type Listener = () => void;

/**
 * Base class of every structure: change notification, fail-fast iteration and optional probing.
 *
 * Subclass it to build your own structure that works with `reactive()` and the `/metrics` entry:
 * call `notify()` once per public call that actually changes state, and iterate through `guard()`.
 */
export abstract class Observable {
  /**
   * Modification counter, incremented by every `notify()`. Live generators compare it to detect concurrent changes.
   */
  protected modCount = 0;
  /**
   * Optional probe that receives work counters (`compare`, `rotation`, `resize`, `visit`). Attached only through the `/metrics` entry; `undefined` otherwise.
   */
  protected probe: Probe | undefined;
  private readonly listeners = new Set<Listener>();

  /** Registers a listener and returns an idempotent unsubscribe function. */
  subscribe(listener: Listener): () => void {
    // Wrap so that subscribing the same function twice yields two independent subscriptions.
    const entry: Listener = () => listener();
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
    };
  }

  /** Bumps modCount, then runs every listener. Throws after all ran if any listener threw. */
  protected notify(): void {
    const errors = this.notifyCollectingErrors();
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, `${errors.length} listeners threw`);
    }
  }

  /**
   * Like `notify()`, but returns the listener errors instead of throwing, so a subclass can
   * report them together with its own errors in one flat `AggregateError`.
   * @internal
   */
  protected notifyCollectingErrors(): unknown[] {
    this.modCount++;
    const errors: unknown[] = [];
    // Snapshot semantics: a listener unsubscribed by an earlier one in this pass still runs once.
    // Iterate over a copy so (un)subscribing inside a listener cannot skip or add calls.
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        errors.push(error);
      }
    }
    return errors;
  }

  /** Calls `compare(a, b)` and reports one `compare` event to the probe, if any. */
  protected cmp<T>(compare: Comparator<T>, a: T, b: T): number {
    this.probe?.count('compare');
    return compare(a, b);
  }

  /** Fail-fast iteration: throws if the structure changed since this method was called. */
  protected guard<T>(source: Iterable<T>): Generator<T> {
    // Captured eagerly: a generator body would only run on the first next().
    const expected = this.modCount;
    return this.guarded(source, expected);
  }

  private *guarded<T>(source: Iterable<T>, expected: number): Generator<T> {
    // Manual iteration instead of for...of: the check must run BEFORE the source resumes,
    // because a resumed source may read state the mutation invalidated (e.g. the adjacency of
    // a vertex that was just removed). Checking before the final next() also catches a
    // mutation made while the last item was suspended at its yield.
    const iterator = source[Symbol.iterator]();
    let exhausted = false;
    try {
      for (;;) {
        if (this.modCount !== expected) throw new ConcurrentModificationError();
        const step = iterator.next();
        if (step.done) {
          exhausted = true;
          return;
        }
        yield step.value;
      }
    } finally {
      // Early exit (break, ConcurrentModificationError): let the source run its cleanup.
      if (!exhausted) iterator.return?.();
    }
  }
}
