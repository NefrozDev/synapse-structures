import type { Comparator } from './compare';
import { ConcurrentModificationError } from './errors';
import type { Probe } from './probe';

export type Listener = () => void;

export abstract class Observable {
  protected modCount = 0;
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
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, `${errors.length} listeners threw`);
    }
  }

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
    for (const item of source) {
      if (this.modCount !== expected) throw new ConcurrentModificationError();
      yield item;
    }
    // Catches a mutation made while the last item was suspended at its yield.
    if (this.modCount !== expected) throw new ConcurrentModificationError();
  }
}
