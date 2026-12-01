import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  Injector,
  provideZonelessChangeDetection,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Queue, Stack } from '@synapse-engineering/structures';
import { reactive } from './reactive';

/** Minimal observable with neither size nor iterator. */
class Counter extends Observable {
  bump(): void {
    this.notify();
  }
}

/** DestroyRef double so the destroyRef option can be driven by hand. */
class FakeDestroyRef implements DestroyRef {
  private readonly callbacks: (() => void)[] = [];
  // DestroyRef gained a `destroyed` flag in Angular 22.
  destroyed = false;
  onDestroy(callback: () => void): () => void {
    this.callbacks.push(callback);
    return () => undefined;
  }
  destroy(): void {
    this.destroyed = true;
    this.callbacks.forEach((cb) => cb());
  }
}

/** Wraps subscribe so the returned unsubscribe can be counted. */
function spyOnUnsubscribe(structure: Observable) {
  const unsubscribe = vi.fn();
  const original = structure.subscribe.bind(structure);
  vi.spyOn(structure, 'subscribe').mockImplementation((listener) => {
    const off = original(listener);
    return () => {
      unsubscribe();
      off();
    };
  });
  return unsubscribe;
}

describe('reactive()', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  it('exposes the wrapped structure', () => {
    const stack = new Stack<number>();
    expect(reactive(stack).structure).toBe(stack);
  });

  it('increments version once per push', () => {
    const stack = new Stack<number>();
    const r = reactive(stack);
    expect(r.version()).toBe(0);
    stack.push(1);
    expect(r.version()).toBe(1);
    stack.push(2);
    expect(r.version()).toBe(2);
  });

  it('tracks size across pushes and pops', () => {
    const stack = new Stack<number>();
    const r = reactive(stack);
    expect(r.size()).toBe(0);
    stack.push(1);
    stack.push(2);
    expect(r.size()).toBe(2);
    stack.pop();
    expect(r.size()).toBe(1);
  });

  it('does not change version on a no-op pop of an empty structure', () => {
    const stack = new Stack<number>();
    const r = reactive(stack);
    stack.pop();
    expect(r.version()).toBe(0);
  });

  it('items returns a fresh readonly snapshot per version', () => {
    const queue = new Queue<number>();
    const r = reactive(queue);
    const first = r.items();
    expect(first).toEqual([]);
    queue.enqueue(1);
    queue.enqueue(2);
    const second = r.items();
    expect(second).toEqual([1, 2]);
    expect(second).not.toBe(first);
    expect(first).toEqual([]);
    // Same version: cached by the computed, no new array.
    expect(r.items()).toBe(second);
  });

  it('select without equal recomputes on every version', () => {
    const stack = new Stack<number>();
    const r = reactive(stack);
    const fn = vi.fn((s: Stack<number>) => s.size > 100);
    const flag = r.select(fn);
    flag();
    stack.push(1);
    flag();
    stack.push(2);
    flag();
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('select with equal does not emit when the result is equal', () => {
    const stack = new Stack<number>();
    const r = reactive(stack);
    const top = r.select((s) => ({ top: s.peek() }), {
      equal: (a, b) => a.top === b.top,
    });
    const seen: unknown[] = [];
    TestBed.runInInjectionContext(() => {
      effect(() => {
        seen.push(top());
      });
    });
    TestBed.tick();
    expect(seen).toHaveLength(1);
    stack.push(1);
    TestBed.tick();
    expect(seen).toHaveLength(2);
    // Same top after another push of the same value: equal result, effect must not rerun.
    stack.push(1);
    TestBed.tick();
    expect(seen).toHaveLength(2);
  });

  it('stops tracking after destroy() and unsubscribes the listener', () => {
    const stack = new Stack<number>();
    const unsubscribe = spyOnUnsubscribe(stack);
    const r = reactive(stack);
    stack.push(1);
    expect(r.version()).toBe(1);
    r.destroy();
    stack.push(2);
    expect(r.version()).toBe(1);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('destroy() is idempotent', () => {
    const stack = new Stack<number>();
    const unsubscribe = spyOnUnsubscribe(stack);
    const r = reactive(stack);
    r.destroy();
    expect(() => r.destroy()).not.toThrow();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes when the owning component is destroyed', () => {
    const stack = new Stack<number>();
    const unsubscribe = spyOnUnsubscribe(stack);

    @Component({
      selector: 'lib-host',
      template: '',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class HostComponent {
      readonly r = reactive(stack);
    }

    const fixture = TestBed.createComponent(HostComponent);
    expect(unsubscribe).not.toHaveBeenCalled();
    fixture.destroy();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    const version = fixture.componentInstance.r.version();
    stack.push(1);
    expect(fixture.componentInstance.r.version()).toBe(version);
  });

  it('does not throw outside an injection context without destroyRef', () => {
    expect(() => reactive(new Stack<number>())).not.toThrow();
  });

  it('uses the destroyRef option when provided', () => {
    const stack = new Stack<number>();
    const ref = new FakeDestroyRef();
    const onDestroy = vi.spyOn(ref, 'onDestroy');
    const r = reactive(stack, { destroyRef: ref });
    expect(onDestroy).toHaveBeenCalledTimes(1);
    stack.push(1);
    expect(r.version()).toBe(1);
    ref.destroy();
    stack.push(2);
    expect(r.version()).toBe(1);
  });

  it('leaves no listener subscribed when the destroyRef is already destroyed', () => {
    const stack = new Stack<number>();
    const subscribe = vi.spyOn(stack, 'subscribe');
    const ref = new FakeDestroyRef();
    // Angular throws from onDestroy when the ref is already destroyed.
    vi.spyOn(ref, 'onDestroy').mockImplementation(() => {
      throw new Error('already destroyed');
    });
    expect(() => reactive(stack, { destroyRef: ref })).toThrow(
      'already destroyed',
    );
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('prefers the destroyRef option over the ambient one', () => {
    const injector = TestBed.inject(Injector);
    const ambientSpy = vi.spyOn(injector.get(DestroyRef), 'onDestroy');
    const ref = new FakeDestroyRef();
    runInInjectionContext(injector, () =>
      reactive(new Stack<number>(), { destroyRef: ref }),
    );
    expect(ambientSpy).not.toHaveBeenCalled();
  });

  it('registers on the ambient DestroyRef inside an injection context', () => {
    const injector = TestBed.inject(Injector);
    const ambientSpy = vi.spyOn(injector.get(DestroyRef), 'onDestroy');
    runInInjectionContext(injector, () => reactive(new Stack<number>()));
    expect(ambientSpy).toHaveBeenCalledTimes(1);
  });

  it('works for structures without size or iterator until they are accessed', () => {
    const counter = new Counter();
    const r = reactive(counter);
    counter.bump();
    expect(r.version()).toBe(1);
  });

  it('re-renders an OnPush component when size changes', async () => {
    const stack = new Stack<number>();

    @Component({
      selector: 'lib-size',
      template: '<span>{{ r.size() }}</span>',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class SizeComponent {
      readonly r = reactive(stack);
    }

    const fixture = TestBed.createComponent(SizeComponent);
    await fixture.whenStable();
    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    expect(text()).toBe('0');
    stack.push(1);
    stack.push(2);
    await fixture.whenStable();
    expect(text()).toBe('2');
  });
});
