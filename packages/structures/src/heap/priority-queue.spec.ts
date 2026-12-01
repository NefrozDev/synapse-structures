import fc from 'fast-check';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { Comparator } from '../core/compare';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe } from '../core/probe';
import { BinaryHeap } from './binary-heap';
import { PriorityQueue } from './priority-queue';

describe('PriorityQueue', () => {
  it('dequeues smallest first', () => {
    const q = new PriorityQueue<number>();
    [5, 1, 4, 2].forEach((v) => q.enqueue(v));
    expect(q.peek()).toBe(1);
    expect([q.dequeue(), q.dequeue(), q.dequeue(), q.dequeue()]).toEqual([
      1, 2, 4, 5,
    ]);
    expect(q.size).toBe(0);
  });

  it('property: dequeue order is sorted ascending', () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), (values) => {
        const q = PriorityQueue.from(values);
        const out: number[] = [];
        while (!q.isEmpty()) out.push(q.dequeue() as number);
        expect(out).toEqual([...values].sort((a, b) => a - b));
      }),
    );
  });

  it('honours a custom comparator in enqueue and from', () => {
    const max = (a: number, b: number) => b - a;
    const q = new PriorityQueue<number>(max);
    [1, 3, 2].forEach((v) => q.enqueue(v));
    expect(q.dequeue()).toBe(3);
    expect(PriorityQueue.from([1, 3, 2], max).dequeue()).toBe(3);
  });

  it('dequeue and peek on empty return undefined without notifying', () => {
    const q = new PriorityQueue<number>();
    const listener = vi.fn();
    q.subscribe(listener);
    expect(q.dequeue()).toBeUndefined();
    expect(q.peek()).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('notifies once per enqueue and per successful dequeue', () => {
    const q = new PriorityQueue<number>();
    const listener = vi.fn();
    q.subscribe(listener);
    q.enqueue(1);
    expect(listener).toHaveBeenCalledTimes(1);
    q.dequeue();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const q = PriorityQueue.from([1, 2]);
    const listener = vi.fn();
    q.subscribe(listener);
    q.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    q.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(q.isEmpty()).toBe(true);
  });

  it('iterates all elements and fails fast on mutation', () => {
    const q = PriorityQueue.from([3, 1, 2]);
    expect(q.toArray().sort()).toEqual([1, 2, 3]);
    const it = q[Symbol.iterator]();
    it.next();
    q.enqueue(0);
    expect(() => it.next()).toThrow(ConcurrentModificationError);
  });

  it('reports the same compare count as BinaryHeap for the same pushes', () => {
    const heapCount = vi.fn();
    const heap = new BinaryHeap<number>();
    attachProbe(heap, { count: heapCount });
    [3, 1, 2].forEach((v) => heap.push(v));

    const queueCount = vi.fn();
    const q = new PriorityQueue<number>();
    attachProbe(q, { count: queueCount });
    [3, 1, 2].forEach((v) => q.enqueue(v));

    expect(queueCount.mock.calls.length).toBeGreaterThan(0);
    expect(queueCount.mock.calls.length).toBe(heapCount.mock.calls.length);
  });

  it('reports compares made by dequeue', () => {
    const q = PriorityQueue.from([1, 2, 3]);
    const count = vi.fn();
    attachProbe(q, { count });
    q.dequeue();
    expect(count).toHaveBeenCalledWith('compare');
  });

  describe('types', () => {
    type Task = { name: string; priority: number };

    it('makes the comparator optional only for numbers and strings', () => {
      expectTypeOf(PriorityQueue<number>).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<number> | undefined]
      >();
      expectTypeOf(PriorityQueue<string>).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<string> | undefined]
      >();
      expectTypeOf(PriorityQueue<Task>).constructorParameters.toEqualTypeOf<
        [compare: Comparator<Task>]
      >();
      expectTypeOf(PriorityQueue.from([1])).toEqualTypeOf<
        PriorityQueue<number>
      >();

      // @ts-expect-error objects have no natural order: a comparator is required
      expect(new PriorityQueue<Task>().size).toBe(0);
      // @ts-expect-error same for from()
      expect(PriorityQueue.from([{ name: 'a', priority: 1 }]).size).toBe(1);
    });

    it('infers the element type from the source before checking the comparator', () => {
      const q = PriorityQueue.from(
        [
          { name: 'later', priority: 2 },
          { name: 'now', priority: 1 },
        ],
        (a, b) => a.priority - b.priority,
      );
      expectTypeOf(q).toEqualTypeOf<PriorityQueue<Task>>();
      expect(q.dequeue()?.name).toBe('now');
    });
  });
});
