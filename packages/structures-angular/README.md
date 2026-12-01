# @synapse-engineering/structures-angular

[![npm version](https://img.shields.io/npm/v/@synapse-engineering/structures-angular)](https://www.npmjs.com/package/@synapse-engineering/structures-angular)
[![CI status](https://github.com/NefrozDev/synapse-structures/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NefrozDev/synapse-structures/actions/workflows/ci.yml)
[![API reference](https://img.shields.io/badge/docs-TypeDoc-blue)](https://nefrozdev.github.io/synapse-structures/)

Angular signals for [`@synapse-engineering/structures`](../structures/README.md): wrap any structure with `reactive()` and read it from components through signals.

> **Angular 22 only.** The peer dependency is `@angular/core ^22.0.0`. Older Angular versions are not supported and will not be. The layer is standalone and zoneless-compatible: no `NgModule`, no decorators, no DI tokens, it only uses the signal primitives.

## Requirements

- Angular **22** (`@angular/core ^22.0.0`)
- `@synapse-engineering/structures` (peer dependency)
- Node.js **>= 22.22**
- **ESM-only**, like the rest of Angular

## Install

```sh
npm install @synapse-engineering/structures @synapse-engineering/structures-angular
```

## Quick start

`reactive(structure)` subscribes to the structure and returns signals that follow it. You keep mutating the structure itself, through `.structure`, and templates read the signals.

```ts
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Stack } from '@synapse-engineering/structures';
import { reactive } from '@synapse-engineering/structures-angular';

@Component({
  selector: 'app-undo-stack',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" (click)="record()">Record</button>
    <button type="button" (click)="undo()" [disabled]="actions.size() === 0">
      Undo
    </button>
    <p>{{ actions.size() }} action(s). Last: {{ top() ?? 'none' }}</p>
    <ul>
      @for (action of actions.items(); track action) {
        <li>{{ action }}</li>
      }
    </ul>
  `,
})
export class UndoStackComponent {
  // Created in an injection context: the subscription is released with the component.
  protected readonly actions = reactive(new Stack<string>());
  protected readonly top = this.actions.select((stack) => stack.peek());
  private counter = 0;

  protected record(): void {
    this.actions.structure.push(`action ${++this.counter}`);
  }

  protected undo(): void {
    this.actions.structure.pop();
  }
}
```

The component is `OnPush`, and that is enough: a signal read in the template marks the view for check when it changes, with or without zone.js.

## What `reactive()` returns

| Member                  | Type                   | Meaning                                                                                 |
| ----------------------- | ---------------------- | --------------------------------------------------------------------------------------- |
| `structure`             | `S`                    | The wrapped structure. Mutate it directly.                                              |
| `version`               | `Signal<number>`       | Incremented once per notification of the structure.                                     |
| `select(fn, { equal })` | `Signal<R>`            | A `computed` derived from the structure. Recomputes after a notification.               |
| `size`                  | `Signal<number>`       | `select((s) => s.size)`. Only for structures that have a numeric `size`.                |
| `items`                 | `Signal<readonly T[]>` | `select((s) => [...s])`. A new snapshot array per change. Only for iterable structures. |
| `destroy()`             | `() => void`           | Unsubscribes from the structure. Idempotent.                                            |

`size` and `items` are created on first access. Where the structure has no `size` or is not iterable, their type is `never`, so using them is a compile error.

```ts
import { Stack } from '@synapse-engineering/structures';
import { reactive } from '@synapse-engineering/structures-angular';

const stack = reactive(new Stack<number>());
const total = stack.select((s) => s.toArray().reduce((sum, n) => sum + n, 0));
const evens = stack.select((s) => s.toArray().filter((n) => n % 2 === 0), {
  equal: (a, b) => a.length === b.length && a.every((n, i) => n === b[i]),
});

stack.structure.push(2);
stack.structure.push(3);
console.log(total()); // 5
console.log(stack.version()); // 2
console.log(evens()); // [2]
stack.destroy(); // see "The destroy contract" below
```

Good to know:

- **One notification per change.** Structures notify once per public call that really changes state (no-ops and reads do not notify; `LRUCache#get` does when a hit reorders the cache). `version` counts those notifications, and several changes in a row are folded into one recomputation when you read a signal.
- **`select` is where you should do the work.** `items` copies the whole structure on every change, which is fine for lists on a screen and wasteful for 100 000 elements. Select what the view needs: `select((tree) => tree.min())`, `select((graph) => graph.edgeCount)`.
- Pass `equal` to `select` to stop a recomputed but equivalent value (a new array with the same content, for example) from notifying consumers.
- The structure is **not deeply reactive**: it notifies when its own state changes, not when you mutate an object stored inside it.
- Selectors run synchronously inside `computed`, so a live generator never sees a concurrent change. Do not mutate the structure from inside a `select` function.

## The destroy contract

`reactive()` subscribes immediately, so something has to unsubscribe:

1. **In an injection context** (a component, a directive, a service, a field initializer, `runInInjectionContext`), it registers `destroy()` on the ambient `DestroyRef` for you. This is the common case, as in the example above.
2. **Outside an injection context** (a plain function, a script, `setTimeout`, most unit tests), nobody can do it for you. Either pass a `DestroyRef`, or **call `destroy()` yourself**, otherwise the subscription lives as long as the structure does.

```ts
import { DestroyRef } from '@angular/core';
import { Queue } from '@synapse-engineering/structures';
import { reactive } from '@synapse-engineering/structures-angular';

// Outside an injection context: you own the cleanup.
const jobs = reactive(new Queue<string>());
jobs.structure.enqueue('first');
console.log(jobs.size()); // 1
jobs.destroy(); // unsubscribes; calling it twice is fine
jobs.structure.enqueue('second');
console.log(jobs.size()); // 1: the signals no longer follow the structure

// Outside an injection context, but with a DestroyRef at hand: pass it.
function createJobs(destroyRef: DestroyRef) {
  return reactive(new Queue<string>(), { destroyRef });
}
```

If the `DestroyRef` is already destroyed when `reactive()` is called, Angular throws and the structure is left with no listener.

The other half of the contract: **selectors only read**. A selector runs inside a `computed`, and anything that notifies there writes to `version` while the `computed` is evaluating, which Angular rejects with `NG0600` ("Writing to signals is not allowed in a `computed`"). Beyond the obvious mutations, watch out for `LRUCache#get`: a hit reorders the cache, so it notifies (except on the most recent entry, which makes the error intermittent). Read an `LRUCache` with `peek()` in a selector, and call `get()` only from event handlers and other code outside `computed`.

```ts
import { LRUCache } from '@synapse-engineering/structures';
import { reactive } from '@synapse-engineering/structures-angular';

const cache = reactive(new LRUCache<string, number>(100));
cache.structure.set('answer', 42);
cache.structure.set('other', 7);

// peek() neither reorders nor notifies: safe inside a selector.
const answer = cache.select((c) => c.peek('answer'));
console.log(answer()); // 42

// get('answer') would reorder the cache, notify, and throw NG0600 here.
const unsafe = cache.select((c) => c.get('answer'));
try {
  unsafe();
} catch (error) {
  console.log(String(error).includes('NG0600')); // true
}
cache.destroy();
```

## API reference

The full API is online at <https://nefrozdev.github.io/synapse-structures/>, generated with [TypeDoc](https://typedoc.org) from the `main` branch. To build it locally, run `npx nx run structures:docs` from the repository root: the HTML ends up in `dist/docs`.

## License

MIT (c) 2026 Steven De Moor (Synapse Engineering)
