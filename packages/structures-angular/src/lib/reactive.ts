import {
  computed,
  DestroyRef,
  inject,
  signal,
  type Signal,
  type ValueEqualityFn,
} from '@angular/core';
import type { Observable } from '@synapse-engineering/structures';

export interface ReactiveSelectOptions<R> {
  equal?: ValueEqualityFn<R>;
}

export interface ReactiveOptions {
  /** Overrides the ambient DestroyRef; required to auto-unsubscribe outside an injection context. */
  destroyRef?: DestroyRef;
}

export interface Reactive<S extends Observable> {
  readonly structure: S;
  /** Incremented once per notification of the structure. */
  readonly version: Signal<number>;
  select<R>(fn: (s: S) => R, options?: ReactiveSelectOptions<R>): Signal<R>;
  readonly size: S extends { size: number } ? Signal<number> : never;
  readonly items: S extends Iterable<infer T> ? Signal<readonly T[]> : never;
  destroy(): void;
}

function ambientDestroyRef(): DestroyRef | null {
  try {
    return inject(DestroyRef, { optional: true });
  } catch {
    // inject() throws when called outside an injection context.
    return null;
  }
}

/**
 * Wraps a core structure so its mutations drive Angular signals.
 * Subscribes to the structure immediately; call destroy() (or provide a DestroyRef)
 * to release the subscription.
 */
export function reactive<S extends Observable>(
  structure: S,
  options: ReactiveOptions = {},
): Reactive<S> {
  const versionState = signal(0);
  let unsubscribe: (() => void) | undefined;

  const select = <R>(
    fn: (s: S) => R,
    selectOptions?: ReactiveSelectOptions<R>,
  ): Signal<R> => {
    const compute = () => {
      versionState();
      return fn(structure);
    };
    return selectOptions?.equal
      ? computed(compute, { equal: selectOptions.equal })
      : computed(compute);
  };

  // Created lazily so structures without size or an iterator never touch them.
  let sizeSignal: Signal<number> | undefined;
  let itemsSignal: Signal<readonly unknown[]> | undefined;

  const destroy = (): void => {
    unsubscribe?.();
    unsubscribe = undefined;
  };

  const result = {
    structure,
    version: versionState.asReadonly(),
    select,
    get size() {
      return (sizeSignal ??= select(
        (s) => (s as unknown as { size: number }).size,
      ));
    },
    get items() {
      return (itemsSignal ??= select((s) => [
        ...(s as unknown as Iterable<unknown>),
      ]));
    },
    destroy,
  };

  // Register before subscribing: onDestroy throws on an already destroyed ref,
  // and that must not leave a listener subscribed.
  const destroyRef = options.destroyRef ?? ambientDestroyRef();
  destroyRef?.onDestroy(destroy);
  unsubscribe = structure.subscribe(() => versionState.update((v) => v + 1));

  return result as unknown as Reactive<S>;
}
