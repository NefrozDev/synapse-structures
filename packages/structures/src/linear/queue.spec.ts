import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe } from '../core/probe';
import { Queue } from './queue';

describe('Queue', () => {
  it('is FIFO', () => {
    const q = new Queue<number>();
    q.enqueue(1);
    q.enqueue(2);
    q.enqueue(3);
    expect(q.peek()).toBe(1);
    expect(q.dequeue()).toBe(1);
    expect(q.dequeue()).toBe(2);
    expect(q.dequeue()).toBe(3);
    expect(q.size).toBe(0);
  });

  it('dequeue and peek on empty return undefined without notifying', () => {
    const q = new Queue<number>();
    const listener = vi.fn();
    q.subscribe(listener);
    expect(q.dequeue()).toBeUndefined();
    expect(q.peek()).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });

  it('notifies once per enqueue and per successful dequeue', () => {
    const q = new Queue<number>();
    const listener = vi.fn();
    q.subscribe(listener);
    q.enqueue(1);
    expect(listener).toHaveBeenCalledTimes(1);
    q.dequeue();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('clear notifies once when non-empty and never when empty', () => {
    const q = Queue.from([1, 2]);
    const listener = vi.fn();
    q.subscribe(listener);
    q.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    q.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(q.isEmpty()).toBe(true);
  });

  it('keeps order across growth with interleaved dequeues', () => {
    const q = new Queue<number>();
    const out: number[] = [];
    for (let i = 0; i < 1000; i++) {
      q.enqueue(i);
      if (i % 2 === 1) out.push(q.dequeue() as number);
    }
    while (!q.isEmpty()) out.push(q.dequeue() as number);
    expect(out).toEqual(Array.from({ length: 1000 }, (_, i) => i));
  });

  it('from() yields front-to-back order', () => {
    const q = Queue.from([1, 2, 3]);
    expect(q.toArray()).toEqual([1, 2, 3]);
    expect([...q]).toEqual([1, 2, 3]);
  });

  it('throws ConcurrentModificationError when enqueued during iteration', () => {
    const q = Queue.from([1, 2, 3]);
    expect(() => {
      for (const v of q) q.enqueue(v);
    }).toThrow(ConcurrentModificationError);
  });

  it('forwards the probe to its inner buffer', () => {
    const q = new Queue<number>();
    const count = vi.fn();
    attachProbe(q, { count });
    for (let i = 0; i < 9; i++) q.enqueue(i);
    expect(count).toHaveBeenCalledWith('resize');
  });
});
