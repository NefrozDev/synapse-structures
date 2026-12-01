# Synapse Structures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and prepare for publishing `@synapse-engineering/structures` (a framework-agnostic data-structures library with DFS/BFS) and `@synapse-engineering/structures-angular` (a signal-based reactive layer).

**Architecture:** An Nx monorepo with two publishable packages. The core is pure TypeScript compiled to ES2022 ESM with zero runtime dependencies. Every mutable structure extends a small `Observable` base that provides `subscribe`, a modification counter and fail-fast iteration. The Angular package wraps any core structure in `reactive()`, which turns mutation notifications into signals.

**Tech Stack:** Nx 24.1, npm, TypeScript 6.0.x, Angular 22.3, ng-packagr 22.3, tsup 9, Vitest 5.1, fast-check, ESLint (flat, typescript-eslint strict), Prettier, TypeDoc, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-01-synapse-structures-design.md`

## Global Constraints

- Node ≥ 22.22. TypeScript `~6.0.0` (Angular 22 requires `>=6.0 <6.1`).
- Core: zero runtime dependencies, `"type": "module"`, ESM + `.d.ts`, target ES2022, `"sideEffects": false`.
- Angular package: peers `@angular/core ^22.0.0` and `@synapse-engineering/structures`; no decorators, no DI.
- No `any` in public types; `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`.
- Reading from an empty structure returns `undefined`. Invalid arguments throw `RangeError` or a library error class.
- All traversals are iterative generators. There is no recursion over user-sized data.
- One notification per public call that actually changes state. No-ops and reads never notify (except `LRUCache.get`).
- Generators throw `ConcurrentModificationError` on the first `next()` after the structure changed.
- Keys use `Map` semantics (SameValueZero).
- Core coverage ≥ 90% lines and branches, enforced in Vitest config (fails CI).
- License MIT. Code, comments and commits in English, using conventional commits.
- **Probe events (spec §9).** Every structure reports through `this.probe?.count(event)`:
  - `compare` on every comparator call (use the protected `cmp(a, b)` helper from Task 2);
  - `rotation` on each AVL rotation;
  - `resize` on each buffer reallocation;
  - `visit` for each node or vertex a traversal or algorithm yields or expands.
- **Probe tests.** Each structure task adds one test that attaches a fake probe with
  `attachProbe` (from `src/core/probe.ts`) and asserts the counts for one known operation.

## Review Focus

1. **Degenerate depth.** 100 000 sorted inserts into `BinarySearchTree`, then `inOrder()`, and a 100 000-vertex path graph with `dfs()`. Both must finish without `RangeError: Maximum call stack`. Tests in Task 6 and Task 11.
2. **Abandoned generator.** After `break` out of a traversal, later mutations must not throw. The check only fires on `next()` of a live generator. Test in Task 2.
3. **Invalid sizes and indices.** `new LRUCache(0)`, `new LRUCache(1.5)`, `FenwickTree.add(-1, …)` and `SegmentTree.query(2, 1)` must throw `RangeError`. Tests in Task 9 and Task 10.
4. **Object keys.** Two structurally equal objects used as `Graph` vertices are two different vertices. Test in Task 11.
5. **Listener that unsubscribes itself or throws.** The other listeners still run, and the mutation is not rolled back. Errors are rethrown after all listeners ran, as an `AggregateError` when there are several. Test in Task 2.

---

### Task 1: Workspace scaffold

**Files:**
- Create: the workspace via `npx create-nx-workspace@24.1.0 synapse-structures --preset=ts --pm=npm --nxCloud=skip` in a temp folder, then move it into `C:\Dev\angularapps\synapse-structures` so `docs/` is kept.
- Create: `packages/structures/` (`@nx/js:library`, bundler none, then add a `build` target running tsup), `packages/structures-angular/` (`@nx/angular:library --publishable --importPath=@synapse-engineering/structures-angular`), `LICENSE` (MIT, Steven De Moor), `.prettierrc`, `eslint.config.mjs`, `.gitignore`, root `README.md`.

**Interfaces:**
- Produces: `npx nx run-many -t lint test build` on both projects. Core public entry is `packages/structures/src/index.ts`, Angular entry is `packages/structures-angular/src/index.ts`.

- [ ] **Step 1:** Run the generator, then pin `typescript@~6.0.0`, `vitest@^5.1.0`, `tsup@^9.0.0` and `fast-check`. Check versions with `npm view` first.
- [ ] **Step 2:** Configure `packages/structures/package.json`: `"name": "@synapse-engineering/structures"`, `"type": "module"`, `"exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } }`, `"sideEffects": false`, `"engines": { "node": ">=22.22" }`, `"publishConfig": { "access": "public", "provenance": true }`. Add tsup config with `format: ['esm'], dts: true, target: 'es2022'`.
- [ ] **Step 3:** Vitest config for the core with `coverage.thresholds: { lines: 90, branches: 90 }`. Use Angular's Vitest unit-test builder for `structures-angular`, or `@analogjs/vitest-angular` if the builder does not support libraries.
- [ ] **Step 4:** Add a placeholder test `it('runs', () => expect(true).toBe(true))` in each package.
- [ ] **Step 5:** Run `npx nx run-many -t lint test build`. Expected: all targets succeed.
- [ ] **Step 6:** `git init`, commit the spec and plan first (`docs: add design spec and implementation plan`), then the scaffold (`chore: scaffold nx workspace`).

### Task 2: Core foundation — Observable base, errors, comparators

**Files:**
- Create: `packages/structures/src/core/observable.ts`, `core/errors.ts`, `core/compare.ts`, `core/collection.ts`
- Test: `packages/structures/src/core/observable.spec.ts`, `core/compare.spec.ts`

**Interfaces:**
- Produces:
  - `type Listener = () => void`
  - `abstract class Observable { subscribe(listener: Listener): () => void; protected notify(): void; protected modCount: number; protected guard<T>(source: Iterable<T>): Generator<T> }`. `notify()` increments `modCount` and then calls the listeners. `guard()` captures `modCount` and throws `ConcurrentModificationError` on each `next()` where it differs.
  - `class ConcurrentModificationError extends Error`, `class GraphError extends Error` (vertex not found, cycle in topological sort, negative weight).
  - `type Comparator<T> = (a: T, b: T) => number`, `defaultCompare(a: number | string, b: number | string): number`
  - `interface Collection<T> extends Iterable<T> { readonly size: number; isEmpty(): boolean; clear(): void; toArray(): T[] }`
  - `src/core/probe.ts`, internal (not exported from `index.ts`):
    - `type ProbeEvent = 'compare' | 'rotation' | 'resize' | 'visit'`;
    - `interface Probe { count(event: ProbeEvent, n?: number): void }`;
    - `function attachProbe(target: Observable, probe: Probe | undefined): void`.
  - `Observable` gains `protected probe: Probe | undefined` and a protected helper `cmp<T>(compare: Comparator<T>, a: T, b: T): number`, which counts `compare` and then delegates.
  - Also fold in the Task 1 review minors: core `tsconfig.lib.json` `types: []`, and a `.gitattributes` with `* text=auto eol=lf`.

- [ ] **Step 1: Write the failing tests** for a test-only `Counter extends Observable`:
  - `attachProbe` with a fake probe, then `cmp` called 3 times, gives `compare` counted 3;
  - with no probe attached, `cmp` still returns the comparator result;
  - `notify()` calls each listener exactly once (`vi.fn()` count 1);
  - the unsubscribe function stops further calls;
  - a listener that unsubscribes itself during notify does not prevent the next listener;
  - one listener throwing still runs the others, then rethrows that error;
  - two listeners throwing produce an `AggregateError` with 2 errors;
  - `guard()` yields all items when there is no mutation;
  - mutation between two `next()` calls throws `ConcurrentModificationError`;
  - mutation after `break` does not throw (Review Focus 2);
  - `defaultCompare(1, 2) < 0`, `defaultCompare('b', 'a') > 0`, `defaultCompare(3, 3) === 0`.
- [ ] **Step 2:** `npx nx test structures`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement. Iterate over a copy of the listener array during notify.
- [ ] **Step 4:** `npx nx test structures`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add observable base, errors and comparators`.

### Task 3: Stack, Queue, Deque

**Files:**
- Create: `src/linear/deque.ts`, `linear/queue.ts`, `linear/stack.ts`, export them from `src/index.ts`
- Test: `src/linear/*.spec.ts`

**Interfaces:**
- Consumes: `Observable`, `Collection<T>` (Task 2).
- Produces:
  - `Deque<T>`: `pushFront(v)`, `pushBack(v)`, `popFront(): T | undefined`, `popBack(): T | undefined`, `peekFront()`, `peekBack()`, `at(i): T | undefined`, `static from<T>(it: Iterable<T>): Deque<T>`. Ring buffer that doubles when full.
  - `Queue<T>`: `enqueue(v)`, `dequeue()`, `peek()`, `from`, built on `Deque`.
  - `Stack<T>`: `push(v)`, `pop()`, `peek()`, `from`. Iteration goes top to bottom.
  - All three implement `Collection<T>`.

- [ ] **Step 1: Write the failing tests:**
  - FIFO/LIFO order;
  - `pop`/`dequeue` on empty returns `undefined` and does **not** notify;
  - each push notifies exactly once;
  - `clear()` on empty does not notify, and on non-empty notifies once;
  - growth past the initial capacity keeps order (push 1 000, wrap-around with interleaved `popFront`);
  - `from([1,2,3]).toArray()` gives `[1,2,3]` for `Queue` and `Deque`, and `[3,2,1]` for `Stack` iteration;
  - iterating while pushing throws `ConcurrentModificationError`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add Stack, Queue and Deque`.

### Task 4: LinkedList, DoublyLinkedList

**Files:**
- Create: `src/linear/linked-list.ts`, `linear/doubly-linked-list.ts`
- Test: matching `.spec.ts` files

**Interfaces:**
- Produces, for both classes:
  - `append(v)`, `prepend(v)`, `insertAt(i, v)` (throws `RangeError` if `i < 0 || i > size`);
  - `removeAt(i): T | undefined`, `remove(v): boolean` (SameValueZero), `indexOf(v): number`, `at(i)`;
  - `reverse()`, `from`.
  - `DoublyLinkedList` adds `removeLast()` and `reversed(): Generator<T>`.

- [ ] **Step 1: Write the failing tests:**
  - `insertAt(0)`, middle and end;
  - `insertAt(size + 1)` throws `RangeError`;
  - `remove` of an absent value returns `false` without notifying;
  - `reverse()` on 0, 1 and n items (no notify for 0 or 1 items, since nothing changes);
  - `indexOf(NaN)` finds `NaN`;
  - `DoublyLinkedList.reversed()` order.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add singly and doubly linked lists`.

### Task 5: BinaryHeap, PriorityQueue

**Files:**
- Create: `src/heap/binary-heap.ts`, `heap/priority-queue.ts`
- Test: matching specs, plus a fast-check property spec

**Interfaces:**
- Produces:
  - `BinaryHeap<T>(compare: Comparator<T> = defaultCompare)`, a min-heap: `push(v)`, `pop()`, `peek()`, `toSortedArray(): T[]` (non-destructive), `static from<T>(it, compare?)` using O(n) heapify. Iteration order is unspecified.
  - `PriorityQueue<T>(compare?)`: `enqueue(v)`, `dequeue()`, `peek()`, delegating to `BinaryHeap`.

- [ ] **Step 1: Write the failing tests:**
  - property: for any `number[]`, popping until empty yields the array sorted ascending;
  - a max-heap via `(a, b) => b - a`;
  - objects with a custom comparator;
  - `toSortedArray()` leaves `size` unchanged and does not notify;
  - `pop()` on empty returns `undefined`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add BinaryHeap and PriorityQueue`.

### Task 6: BinarySearchTree + tree traversals

**Files:**
- Create: `src/tree/binary-search-tree.ts`, `tree/tree-node.ts`, `tree/traversals.ts`
- Test: matching specs

**Interfaces:**
- Produces:
  - `BinarySearchTree<T>(compare?)` (sorted set):
    - `add(v): boolean` (`false` and no notify when an equal element exists);
    - `delete(v): boolean`, `has(v)`;
    - `min()`, `max()`, `floor(v)`, `ceiling(v)`, each returning `T | undefined`;
    - `height(): number`.
  - Traversals: `preOrder()`, `inOrder()`, `postOrder()`, `levelOrder()`, each `Generator<T>` and guarded. Default iteration is `inOrder`.
  - `traversals.ts` exports iterative helpers over `TreeNode<T> { value: T; left?: TreeNode<T>; right?: TreeNode<T> }` that `AVLTree` reuses.

- [ ] **Step 1: Write the failing tests:**
  - the four orders on the fixed tree from inserts `[8,3,10,1,6,14,4,7,13]`:
    - pre: `[8,3,1,6,4,7,10,14,13]`;
    - in: sorted;
    - post: `[1,4,7,6,3,13,14,10,8]`;
    - level: `[8,3,10,1,6,14,4,7,13]`;
  - deleting a leaf, a node with one child and a node with two children;
  - a duplicate `add` returns `false`;
  - a generator stops after `break` (spy on the comparator: no extra calls);
  - Review Focus 1: 100 000 ascending inserts, then `[...tree.inOrder()].length === 100000` without a stack overflow. Insert and delete must be iterative.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add BinarySearchTree with iterative traversals`.

### Task 7: AVLTree

**Files:**
- Create: `src/tree/avl-tree.ts`
- Test: `tree/avl-tree.spec.ts` (with fast-check)

**Interfaces:**
- Consumes: the traversal helpers and `TreeNode` (Task 6).
- Produces: `AVLTree<T>` with the same public API as `BinarySearchTree<T>`. Its `height()` is O(1), read from the stored node height.

- [ ] **Step 1: Write the failing tests:**
  - property: after random add/delete sequences, every node's balance factor is within [-1, 1] (test-only `__checkInvariants()` exported from an internal module, not from `index.ts`);
  - in-order is sorted and unique;
  - 100 000 ascending inserts give `height() <= 1.45 * log2(n + 2)`;
  - one rotation-triggering `add` notifies exactly once.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add AVLTree`.

### Task 8: Trie

**Files:**
- Create: `src/tree/trie.ts`
- Test: `tree/trie.spec.ts`

**Interfaces:**
- Produces: `Trie implements Collection<string>`:
  - `insert(word): boolean`, `has(word)`, `delete(word): boolean`, `hasPrefix(prefix)`;
  - `withPrefix(prefix): Generator<string>` (guarded, lexicographic order);
  - `static from(words)`.
  - Iteration yields all words in lexicographic order.

- [ ] **Step 1: Write the failing tests:**
  - `insert('car')` then `has('ca') === false` and `hasPrefix('ca') === true`;
  - deleting `'car'` keeps `'cart'`;
  - deleting an absent word returns `false` without notifying;
  - an empty-string word is supported;
  - `withPrefix('')` yields everything;
  - unicode words (`'été'`) work.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add Trie`.

### Task 9: SegmentTree, FenwickTree

**Files:**
- Create: `src/range/segment-tree.ts`, `range/fenwick-tree.ts`
- Test: matching specs (fast-check against a naive reduce)

**Interfaces:**
- Produces:
  - `SegmentTree<T>(values: readonly T[], combine: (a: T, b: T) => T, identity: T)`:
    - `update(i, v)`, `query(start, end): T` over the half-open range `[start, end)`, `get(i)`;
    - `size`. Iteration goes over values by index.
  - `FenwickTree(sizeOrValues: number | readonly number[])`:
    - `add(i, delta)`, `prefixSum(i)` (sum of `[0, i]`), `rangeSum(start, end)` (half-open `[start, end)`), `get(i)`;
    - `size`. Indices are 0-based.
  - Neither has `clear()`, because the size is fixed. They implement `Iterable` but not `Collection`.

- [ ] **Step 1: Write the failing tests:**
  - property: random arrays, point updates and ranges match a naive reduction, for both sum and min (`Math.min`, `Infinity`);
  - `query(i, i)` returns `identity`;
  - `query(2, 1)`, `add(-1, …)` and `add(size, …)` throw `RangeError` (Review Focus 3);
  - `update` notifies once.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add SegmentTree and FenwickTree`.

### Task 10: UnionFind, LRUCache

**Files:**
- Create: `src/sets/union-find.ts`, `sets/lru-cache.ts`
- Test: matching specs

**Interfaces:**
- Produces:
  - `UnionFind<K>`:
    - `add(k): boolean`, `find(k): K | undefined`, `union(a, b): boolean` (adds missing keys; `false` if already connected);
    - `connected(a, b): boolean`, `setCount: number`, `sets(): Generator<K[]>`.
    - Uses path compression and union by rank. Iteration yields all keys.
  - `LRUCache<K, V>(capacity: number, options?: { onEvict?: (key: K, value: V) => void })`:
    - `get(k)` (reorders and notifies on a hit only), `peek(k)`, `set(k, v)`, `has(k)`, `delete(k)`;
    - `capacity`, `size`, `clear()`.
    - Iterates `[K, V]` from most to least recently used.

- [ ] **Step 1: Write the failing tests:**
  - `union` of already-connected keys returns `false` without notifying;
  - `setCount` after unions;
  - `sets()` partitions all keys;
  - LRU eviction order with capacity 2;
  - `onEvict` called once with the evicted pair;
  - a `get` miss does not notify, and a `get` hit notifies once;
  - `peek` never notifies;
  - `new LRUCache(0)` and `new LRUCache(1.5)` throw `RangeError` (Review Focus 3);
  - `set` on an existing key updates the value, moves it to most recent and does not evict.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add UnionFind and LRUCache`.

### Task 11: Graph + DFS/BFS

**Files:**
- Create: `src/graph/graph.ts`
- Test: `graph/graph.spec.ts`

**Interfaces:**
- Produces: `Graph<K, E = undefined>(options?: { directed?: boolean })`, undirected by default.
  - Vertices: `addVertex(k): boolean`, `removeVertex(k): boolean` (also removes the vertex's edges), `hasVertex`.
  - Edges: `addEdge(from, to, ...data: E extends undefined ? [] : [E])` (creates missing vertices, replaces existing edge data, allows self-loops), `removeEdge(from, to): boolean`, `hasEdge`, `getEdge(from, to): E | undefined`.
  - Queries: `neighbors(k): Generator<K>`, `vertices()`, `edges(): Generator<[K, K, E]>`, `vertexCount`, `edgeCount`, `directed`.
  - Traversals: `dfs(start): Generator<K>` (preorder, neighbors in insertion order) and `bfs(start): Generator<K>`.
  - An unknown vertex throws `GraphError`. Iteration yields the vertices.

- [ ] **Step 1: Write the failing tests:**
  - on the fixed graph A–B, A–C, B–D, C–D, D–E: `dfs('A')` gives `['A','B','D','C','E']` and `bfs('A')` gives `['A','B','C','D','E']`;
  - a directed graph does not traverse backwards;
  - `addEdge` on an existing edge replaces the data and keeps `edgeCount` unchanged;
  - `addEdge('X','Y')` creates both vertices and notifies **once**;
  - a self-loop is counted once in `edgeCount`;
  - `removeVertex` cleans up incident edges;
  - two `{ id: 1 }` objects are two vertices (Review Focus 4);
  - a 100 000-vertex path graph `dfs` completes (Review Focus 1);
  - `dfs('missing')` throws `GraphError`;
  - type test (`expectTypeOf`): `Graph<string, number>.addEdge('a','b')` without weight is a type error.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement the adjacency as `Map<K, Map<K, E>>`. For an undirected graph, mirror each edge in both directions.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add Graph with DFS and BFS`.

### Task 12: Graph algorithms

**Files:**
- Create: `src/graph/algorithms.ts`. These are methods on `Graph` that delegate to free functions in this file.
- Test: `graph/algorithms.spec.ts`

**Interfaces:**
- Consumes: `Graph` (Task 11), `PriorityQueue` (Task 5), `UnionFind` optional.
- Produces, as `Graph` methods:
  - `hasCycle(): boolean`. For undirected graphs, the parent edge does not count as a cycle, but a self-loop does.
  - `topologicalSort(): K[]` (Kahn's algorithm; throws `GraphError` if undirected or cyclic).
  - `connectedComponents(): K[][]` (weakly connected for directed graphs).
  - `shortestPath(from, to): K[] | undefined` (BFS).
  - `dijkstra(from, weight?): DijkstraResult<K>`, where `weight` is `(edge: E) => number` and is required unless `E extends number`.
  - `interface DijkstraResult<K> { distances: Map<K, number>; previous: Map<K, K>; pathTo(to: K): K[] | undefined }`

- [ ] **Step 1: Write the failing tests:**
  - `hasCycle`:
    - undirected tree → `false`;
    - undirected triangle → `true`;
    - directed A→B, B→C, A→C → `false`;
    - directed A→B, B→A → `true`;
    - self-loop → `true`;
  - `topologicalSort` on a DAG respects every edge (check via index positions);
  - `topologicalSort` throws `GraphError` on a cycle and on an undirected graph;
  - two components;
  - `shortestPath` to an unreachable vertex returns `undefined`, and `shortestPath(a, a)` returns `[a]`;
  - `dijkstra` on a weighted fixture A–B 4, A–C 1, C–B 2, B–D 1 gives `distances.get('D') === 4` and `pathTo('D')` gives `['A','C','B','D']`;
  - an unreachable vertex is absent from `distances`;
  - a negative weight throws `GraphError`;
  - the algorithms never call listeners (spy).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. All algorithms are iterative.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(structures): add graph algorithms`.

### Task 13: Angular `reactive()`

**Files:**
- Create: `packages/structures-angular/src/lib/reactive.ts`, export from `src/index.ts`
- Test: `src/lib/reactive.spec.ts`

**Interfaces:**
- Consumes: `Observable` and `Collection<T>` from `@synapse-engineering/structures`. Export `Observable` from the core index if not done.
- Produces:
  ```ts
  interface Reactive<S extends Observable> {
    readonly structure: S;
    readonly version: Signal<number>;
    select<R>(fn: (s: S) => R, options?: { equal?: ValueEqualityFn<R> }): Signal<R>;
    readonly size: S extends { size: number } ? Signal<number> : never;
    readonly items: S extends Iterable<infer T> ? Signal<readonly T[]> : never;
    destroy(): void;
  }
  function reactive<S extends Observable>(structure: S, options?: { destroyRef?: DestroyRef }): Reactive<S>
  ```
  `select` is `computed(() => { version(); return fn(structure); }, options)`. When called in an injection context, `reactive` uses `inject(DestroyRef, { optional: true })` and registers `destroy`.

- [ ] **Step 1: Write the failing tests** (TestBed, zoneless):
  - `version()` increments once per push;
  - `size()` tracks pushes and pops;
  - a no-op `pop` on empty does not change `version`;
  - `select` with `equal` does not emit a new reference when the result is equal (an `effect` runs once);
  - after `destroy()`, mutations no longer change `version` (the listener was unsubscribed);
  - created inside a component that is then destroyed: the listener is unsubscribed (spy on the returned unsubscribe);
  - created outside an injection context, with no `destroyRef`, it does not throw.
- [ ] **Step 2:** `npx nx test structures-angular`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx nx test structures-angular`. Expected: PASS.
- [ ] **Step 5:** `npx nx build structures-angular`. Expected: APF output in `dist/packages/structures-angular`.
- [ ] **Step 6:** Commit `feat(structures-angular): add reactive() signal wrapper`.

### Task 13b: Metrics entry — `instrument()` and `compareStructures()`

**Files:**
- Create: `packages/structures/src/metrics/index.ts`, `metrics/instrument.ts`, `metrics/recorder.ts`, `metrics/compare-structures.ts`, `metrics/rng.ts`
- Modify: `packages/structures/tsup.config.ts` (second entry `metrics/index`), and `package.json` `exports["./metrics"]` with `types` + `import`
- Test: `metrics/*.spec.ts`

**Interfaces:**
- Consumes: `attachProbe`, `Probe`, `ProbeEvent` (Task 2), and every structure.
- Produces:
  - `interface MethodStats { calls: number; totalMs: number; avgMs: number; p95Ms: number }`
  - `interface MetricsReport { methods: Record<string, MethodStats>; counters: Record<ProbeEvent, number> }`
  - `interface MetricsRecorder { report(): MetricsReport; reset(): void }`
  - `type Instrumented<S extends Observable> = S & { readonly metrics: MetricsRecorder }`
  - `function instrument<S extends Observable>(structure: S, options?: { now?: () => number }): Instrumented<S>`:
    - Proxy-based; function properties are wrapped and called with `this` set to the target;
    - getters pass through, and `Symbol.iterator` and generator methods count calls only;
    - p95 comes from a reservoir of 1 024 samples.
  - `interface Workload<S> { name: string; run(structure: S, rng: () => number): void }`
  - `interface ComparisonResult { candidate: string; medianMs: number; counters: Record<ProbeEvent, number> }`
  - `function compareStructures<S extends Observable>(workload: Workload<S>, candidates: Record<string, () => S>, options?: { runs?: number; warmup?: number; seed?: number; now?: () => number }): { results: ComparisonResult[]; toTable(): string }`
    - Defaults: `runs` 5, `warmup` 1, `seed` 42.
  - `function createRng(seed: number): () => number` (mulberry32, values in [0, 1)).

- [ ] **Step 1: Write the failing tests:**
  - `instrument(new Stack())` then 3 pushes and 1 pop gives `report().methods.push.calls === 3` and `pop.calls === 1`;
  - the instrumented structure behaves the same: `peek()` result and `size` are unchanged;
  - with an injected `now` returning 0, 10, 20, 30…: `totalMs`, `avgMs` and `p95Ms` are exact;
  - `instrument(new AVLTree())` with 3 ascending adds gives `counters.rotation >= 1` and `counters.compare > 0`;
  - `reset()` zeroes everything;
  - a method that throws still records the call and rethrows the same error;
  - uninstrumented structures emit nothing (a non-instrumented twin's probe field stays `undefined`);
  - `createRng(42)` gives a deterministic sequence, all values in [0, 1);
  - `compareStructures` with a fake `now`:
    - one result per candidate, in insertion order;
    - the workload runs `runs + warmup` times per candidate (spy);
    - warm-up runs are excluded from the median;
    - `toTable()` contains every candidate name;
  - `runs: 0` throws `RangeError`.
- [ ] **Step 2:** `npx nx test structures`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx nx test structures`, then `npx nx build structures`. Expected: PASS, and `dist/metrics/index.js` plus `.d.ts` exist.
- [ ] **Step 5:** Commit `feat(structures): add metrics entry with instrument and compareStructures`.

### Task 14: Docs and benchmarks

**Files:**
- Create: `packages/structures/README.md` (incl. a Metrics section: instrument, compareStructures, "counters are reliable, timings indicative"), `packages/structures-angular/README.md`, `typedoc.json` (entry points incl. `src/metrics/index.ts`), `packages/structures/bench/*.bench.ts`
- Modify: root `README.md`, `CONTRIBUTING.md`

- [ ] **Step 1:** Write the READMEs:
  - install and quick start;
  - a complexity table with Big-O for every public operation;
  - DFS/BFS and Dijkstra examples;
  - an Angular example with `reactive()` in an OnPush component;
  - the destroy contract outside injection contexts;
  - the "Angular 22 only" note.
- [ ] **Step 2:** Configure TypeDoc for both entry points and add an Nx target `docs`. Run `npx nx run structures:docs`. Expected: HTML generated with no warnings about undocumented exports. Add TSDoc to every export that lacks one.
- [ ] **Step 3:** Add `vitest bench` for heap push/pop, AVL add and graph bfs on 100 000 items, through an Nx target `bench`, which is not run in CI.
- [ ] **Step 4:** Commit `docs: add package READMEs, API docs and benchmarks`.

### Task 15: CI and release

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/dependabot.yml`
- Modify: `nx.json` (release config)

- [ ] **Step 1:** Write `ci.yml`. It runs on PR and on push to `main`, with Node 24, `npm ci`, and `npx nx affected -t lint test build` (the coverage thresholds already fail the test target).
- [ ] **Step 2:** Configure `nx.json` `release`: `projectsRelationship: "independent"`, conventional commits, a GitHub release and changelog per project.
- [ ] **Step 3:** Write `release.yml`. It is triggered by `workflow_dispatch`, has `permissions: id-token: write, contents: write`, and runs `npx nx release --yes`. Publishing uses npm trusted publishing (OIDC) with provenance, and there is no `NPM_TOKEN` secret.
- [ ] **Step 4:** Run `npx nx release --dry-run` locally. Expected: both packages at `0.1.0`, with no errors.
- [ ] **Step 5:** Run `npx nx run-many -t lint test build`. Expected: all green.
- [ ] **Step 6:** Commit `ci: add CI, release workflow and dependabot`.
- [ ] **Step 7 (author):** Create the public GitHub repo, push, and configure trusted publishers on npmjs.com for both packages. These are manual steps for the author: account and settings changes.
