import { ConcurrentModificationError, GraphError } from './errors';
import { Observable } from './observable';
import { attachProbe, type Probe, type ProbeEvent } from './probe';

class Counter extends Observable {
  private readonly items: number[] = [];

  add(n: number): void {
    this.items.push(n);
    this.notify();
  }

  touch(): void {
    this.notify();
  }

  get version(): number {
    return this.modCount;
  }

  compareWith(
    a: number,
    b: number,
    fn = (x: number, y: number) => x - y,
  ): number {
    return this.cmp(fn, a, b);
  }

  iterate(): Generator<number> {
    return this.guard(this.items);
  }

  guardOver<T>(source: Iterable<T>): Generator<T> {
    return this.guard(source);
  }
}

function fakeProbe(): Probe & { counts: Partial<Record<ProbeEvent, number>> } {
  const counts: Partial<Record<ProbeEvent, number>> = {};
  return {
    counts,
    count(event, n = 1) {
      counts[event] = (counts[event] ?? 0) + n;
    },
  };
}

describe('Observable', () => {
  describe('probe / cmp', () => {
    it('counts compare events once per cmp call', () => {
      const c = new Counter();
      const probe = fakeProbe();
      attachProbe(c, probe);
      c.compareWith(1, 2);
      c.compareWith(2, 1);
      c.compareWith(3, 3);
      expect(probe.counts.compare).toBe(3);
    });

    it('returns the comparator result with and without a probe', () => {
      const c = new Counter();
      expect(c.compareWith(5, 2)).toBe(3);
      attachProbe(c, fakeProbe());
      expect(c.compareWith(5, 2)).toBe(3);
    });

    it('stops counting once the probe is detached', () => {
      const c = new Counter();
      const probe = fakeProbe();
      attachProbe(c, probe);
      attachProbe(c, undefined);
      c.compareWith(1, 2);
      expect(probe.counts.compare).toBeUndefined();
    });

    it('does not count other events from cmp', () => {
      const c = new Counter();
      const probe = fakeProbe();
      attachProbe(c, probe);
      c.compareWith(1, 2);
      expect(Object.keys(probe.counts)).toEqual(['compare']);
    });
  });

  describe('subscribe / notify', () => {
    it('calls each listener exactly once per notify', () => {
      const c = new Counter();
      const a = vi.fn();
      const b = vi.fn();
      c.subscribe(a);
      c.subscribe(b);
      c.add(1);
      expect(a).toHaveBeenCalledTimes(1);
      expect(b).toHaveBeenCalledTimes(1);
    });

    it('increments modCount on each notify', () => {
      const c = new Counter();
      c.add(1);
      c.touch();
      expect(c.version).toBe(2);
    });

    it('bumps modCount before listeners run', () => {
      const c = new Counter();
      let seen = -1;
      c.subscribe(() => (seen = c.version));
      c.touch();
      expect(seen).toBe(1);
    });

    it('stops calling a listener after unsubscribe', () => {
      const c = new Counter();
      const a = vi.fn();
      const off = c.subscribe(a);
      c.add(1);
      off();
      c.add(2);
      expect(a).toHaveBeenCalledTimes(1);
    });

    it('makes unsubscribe idempotent', () => {
      const c = new Counter();
      const a = vi.fn();
      const b = vi.fn();
      const off = c.subscribe(a);
      c.subscribe(b);
      off();
      off();
      c.add(1);
      expect(a).not.toHaveBeenCalled();
      expect(b).toHaveBeenCalledTimes(1);
    });

    it('does not skip the next listener when one unsubscribes itself during notify', () => {
      const c = new Counter();
      const second = vi.fn();
      const off = c.subscribe(() => off());
      c.subscribe(second);
      c.add(1);
      expect(second).toHaveBeenCalledTimes(1);
    });

    it('does not call a listener added during notify until the next notify', () => {
      const c = new Counter();
      const late = vi.fn();
      c.subscribe(() => {
        c.subscribe(late);
      });
      c.touch();
      expect(late).not.toHaveBeenCalled();
    });

    it('runs all listeners then rethrows a single error as is', () => {
      const c = new Counter();
      const boom = new Error('boom');
      const after = vi.fn();
      c.subscribe(() => {
        throw boom;
      });
      c.subscribe(after);
      expect(() => c.add(1)).toThrow(boom);
      expect(after).toHaveBeenCalledTimes(1);
    });

    it('throws an AggregateError when several listeners throw', () => {
      const c = new Counter();
      const e1 = new Error('e1');
      const e2 = new Error('e2');
      c.subscribe(() => {
        throw e1;
      });
      c.subscribe(() => {
        throw e2;
      });
      let caught: unknown;
      try {
        c.add(1);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(AggregateError);
      expect((caught as AggregateError).errors).toEqual([e1, e2]);
    });

    it('keeps the mutation applied when a listener throws', () => {
      const c = new Counter();
      c.subscribe(() => {
        throw new Error('boom');
      });
      expect(() => c.add(1)).toThrow('boom');
      expect(c.version).toBe(1);
      expect([...c.iterate()]).toEqual([1]);
    });

    it('still runs a listener unsubscribed by an earlier listener in the same notify', () => {
      const c = new Counter();
      const second = vi.fn();
      let offSecond: () => void = () => undefined;
      c.subscribe(() => offSecond());
      offSecond = c.subscribe(second);
      c.touch();
      expect(second).toHaveBeenCalledTimes(1);
      c.touch();
      expect(second).toHaveBeenCalledTimes(1);
    });

    it('does not throw when there are no listeners', () => {
      expect(() => new Counter().touch()).not.toThrow();
    });
  });

  describe('guard', () => {
    it('yields all items when there is no mutation', () => {
      const c = new Counter();
      c.add(1);
      c.add(2);
      c.add(3);
      expect([...c.iterate()]).toEqual([1, 2, 3]);
    });

    it('does not notify listeners or touch the probe', () => {
      const c = new Counter();
      c.add(1);
      const probe = fakeProbe();
      attachProbe(c, probe);
      const l = vi.fn();
      c.subscribe(l);
      expect([...c.iterate()]).toEqual([1]);
      expect(l).not.toHaveBeenCalled();
      expect(probe.counts).toEqual({});
    });

    it('throws ConcurrentModificationError when mutated between next() calls', () => {
      const c = new Counter();
      c.add(1);
      c.add(2);
      const it = c.iterate();
      expect(it.next().value).toBe(1);
      c.add(3);
      expect(() => it.next()).toThrow(ConcurrentModificationError);
    });

    it('throws on the next() that would finish when mutated while suspended on the last item', () => {
      const c = new Counter();
      c.add(1);
      const it = c.iterate();
      expect(it.next().value).toBe(1);
      c.touch();
      expect(() => it.next()).toThrow(ConcurrentModificationError);
    });

    it('does not throw when mutated after break', () => {
      const c = new Counter();
      c.add(1);
      c.add(2);
      for (const item of c.iterate()) {
        expect(item).toBe(1);
        break;
      }
      expect(() => c.add(3)).not.toThrow();
      expect([...c.iterate()]).toEqual([1, 2, 3]);
    });

    it('captures modCount at call time, before the first next()', () => {
      const c = new Counter();
      c.add(1);
      const it = c.iterate();
      c.add(2);
      expect(() => it.next()).toThrow(ConcurrentModificationError);
    });

    describe('source lifecycle', () => {
      // A spy source: records how far it was resumed and whether it was closed.
      function spySource(): {
        source: Generator<number>;
        resumed: number[];
        closed: () => boolean;
      } {
        const resumed: number[] = [];
        let finished = false;
        function* source(): Generator<number> {
          try {
            for (let i = 1; i <= 3; i++) {
              resumed.push(i);
              yield i;
            }
          } finally {
            finished = true;
          }
        }
        return { source: source(), resumed, closed: () => finished };
      }

      it('does not resume the source after a mutation', () => {
        const c = new Counter();
        const spy = spySource();
        const it = c.guardOver(spy.source);
        expect(it.next().value).toBe(1);
        c.touch();
        expect(() => it.next()).toThrow(ConcurrentModificationError);
        expect(spy.resumed).toEqual([1]);
      });

      it('does not start the source when mutated before the first next()', () => {
        const c = new Counter();
        const spy = spySource();
        const it = c.guardOver(spy.source);
        c.touch();
        expect(() => it.next()).toThrow(ConcurrentModificationError);
        expect(spy.resumed).toEqual([]);
      });

      it('closes the source when the consumer breaks early', () => {
        const c = new Counter();
        const spy = spySource();
        for (const item of c.guardOver(spy.source)) {
          expect(item).toBe(1);
          break;
        }
        expect(spy.resumed).toEqual([1]);
        expect(spy.closed()).toBe(true);
      });

      it('closes the source when it throws ConcurrentModificationError', () => {
        const c = new Counter();
        const spy = spySource();
        const it = c.guardOver(spy.source);
        it.next();
        c.touch();
        expect(() => it.next()).toThrow(ConcurrentModificationError);
        expect(spy.closed()).toBe(true);
      });

      it('propagates an error thrown by the source', () => {
        const c = new Counter();
        const boom = new Error('boom');
        function* failing(): Generator<number> {
          yield 1;
          throw boom;
        }
        const it = c.guardOver(failing());
        expect(it.next().value).toBe(1);
        expect(() => it.next()).toThrow(boom);
      });

      it('yields every item of a source then completes', () => {
        const c = new Counter();
        const spy = spySource();
        expect([...c.guardOver(spy.source)]).toEqual([1, 2, 3]);
        expect(spy.closed()).toBe(true);
      });
    });
  });
});

describe('errors', () => {
  it('names and types ConcurrentModificationError', () => {
    const e = new ConcurrentModificationError();
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('ConcurrentModificationError');
    expect(e.message.length).toBeGreaterThan(0);
  });

  it('keeps a custom message', () => {
    expect(new ConcurrentModificationError('x').message).toBe('x');
  });

  it('names and types GraphError', () => {
    const e = new GraphError('vertex not found');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('GraphError');
    expect(e.message).toBe('vertex not found');
  });
});
