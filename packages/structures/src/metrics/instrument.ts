import type { Observable } from '../core/observable';
import { attachProbe } from '../core/probe';
import { Recorder, systemNow, type MetricsRecorder } from './recorder';

/** A structure returned by {@link instrument}: the same API plus a read-only `metrics` recorder. */
export type Instrumented<S extends Observable> = S & {
  /** Recorder of this proxy. It shadows any `metrics` member of the structure itself. */
  readonly metrics: MetricsRecorder;
};

type Method = (...args: unknown[]) => unknown;

// Proxy -> real structure, so that instrumenting a proxy again targets the real structure.
const targets = new WeakMap<object, Observable>();

/**
 * Wraps a structure in a proxy that records, for each method called through it, the call count
 * and the total, average and p95 durations, plus the structure's probe counters (`compare`,
 * `rotation`, `resize`, `visit`). Read them with `metrics.report()`.
 *
 * Counters are reliable; timings are indicative (JavaScript timers are noisy).
 *
 * - Methods run with `this` set to the real structure, so `#private` fields work. Only calls made
 *   through the proxy are timed, not the calls a method makes internally.
 * - Getters and setters pass through untimed. `constructor` and `Object.prototype` methods are not
 *   wrapped. Symbol-keyed methods are reported as `String(key)`, e.g. `Symbol(Symbol.iterator)`.
 * - For `[Symbol.iterator]` and generator methods only the call count is meaningful: the time
 *   covers creating the iterator, not consuming it.
 * - The probe is attached to the real structure, so operations made on it directly still count.
 * - One instrument per structure: instrumenting it again (directly or through an earlier proxy)
 *   attaches a new probe, and the earlier recorder stops receiving counters.
 *
 * @param options.now - Clock in milliseconds. Defaults to `performance.now`.
 */
export function instrument<S extends Observable>(
  structure: S,
  options: { now?: () => number } = {},
): Instrumented<S> {
  const target = (targets.get(structure) ?? structure) as S;
  const now = options.now ?? systemNow;
  const recorder = new Recorder();
  const metrics: MetricsRecorder = Object.freeze({
    report: () => recorder.report(),
    reset: () => recorder.reset(),
  });
  attachProbe(target, recorder.probe);

  const wrappers = new Map<
    string | symbol,
    { original: Method; wrapper: Method }
  >();
  const wrap = (key: string | symbol, original: Method): Method => {
    const cached = wrappers.get(key);
    // Re-wrap if an own function property was reassigned since the last read.
    if (cached?.original === original) return cached.wrapper;
    const name = String(key);
    const wrapper: Method = (...args) => {
      const start = now();
      try {
        return Reflect.apply(original, target, args);
      } finally {
        recorder.record(name, now() - start);
      }
    };
    wrappers.set(key, { original, wrapper });
    return wrapper;
  };

  const proxy = new Proxy(target, {
    get(t, key) {
      if (key === 'metrics') return metrics;
      const method = findMethod(t, key);
      // Receiver = target: accessors run on the real structure, where #private fields live.
      return method === undefined ? Reflect.get(t, key, t) : wrap(key, method);
    },
    set(t, key, value) {
      return Reflect.set(t, key, value, t);
    },
  }) as Instrumented<S>;
  targets.set(proxy, target);
  return proxy;
}

/** The function held by a data property `key`, own or inherited below `Object.prototype`. */
function findMethod(target: object, key: string | symbol): Method | undefined {
  if (key === 'constructor') return undefined;
  let owner: object | null = target;
  while (owner !== null && owner !== Object.prototype) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key);
    if (descriptor !== undefined) {
      // Accessors are not methods: their getter must run, not be wrapped.
      return typeof descriptor.value === 'function'
        ? (descriptor.value as Method)
        : undefined;
    }
    owner = Object.getPrototypeOf(owner) as object | null;
  }
  return undefined;
}
