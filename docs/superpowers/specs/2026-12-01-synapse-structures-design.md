# Synapse Structures — Design

Date: 2026-12-01 · Status: draft, awaiting approval

## 1. Intent

An open-source TypeScript library of advanced data structures, published under the
`@synapse-engineering` npm organization (already created, free plan, public packages).

It has two jobs at once:

- **Showcase** for Synapse Engineering: the code, tests, docs and tooling are meant to be read
  by other developers and judged on quality.
- **Real dependency** of the author's own Angular apps: the API must be stable, strictly typed
  and fast enough for production use.

The author's main need: graph and tree traversals (DFS/BFS) inside Angular apps, plus a broad
catalogue of advanced structures.

## 2. Goals, non-goals, anti-goals

**Goals**
- Framework-agnostic core with zero runtime dependencies.
- Thin Angular layer exposing structures as signals, for OnPush templates.
- DFS/BFS (and the classic graph algorithms built on them) as first-class API.
- Showcase-grade quality: strict types, high test coverage, generated API docs, CI, provenance.

**Non-goals (v1)**
- A demo/playground web app (a later project; it will then have to meet WCAG 2.2 AA).
- Persistent/immutable structures, concurrent structures, Web Worker integration.
- Support for Angular versions below the chosen peer range.

**Anti-goals** (failure even if it works)
- Angular leaking into the core package.
- Recursive traversals that overflow the stack on large inputs.
- `any` in public types, or APIs that lose the element type.
- A breaking change in the core forced only by an Angular major bump.

## 3. Constraints (verified on npm 2026-12-01)

| Tool | Version | Note |
|------|---------|------|
| Node.js | 24.x (local 24.15) | Angular 22 engines: `^22.22.3 \|\| ^24.15.0 \|\| >=26` |
| Nx | 24.1 | `@nx/angular` 24.1 supports Angular/ng-packagr 20–22 |
| Angular / ng-packagr | 22.3 | |
| TypeScript | **6.0.x** | Angular 22 requires `>=6.0 <6.1`; TS 7 is not usable yet |
| Vitest | 5.1 | |
| tsup | 9.0 | |

## 4. Approaches considered

1. **Nx monorepo, two published packages** — *chosen.* Independent versioning: an Angular major
   bump only moves the Angular package. Matches the author's usual stack (Nx, `nx release`,
   `nx affected`).
2. Single package with an `/angular` subpath export — simplest install and build, but one shared
   version, and `@angular/core` appears in the core package's metadata.
3. npm workspaces + Changesets — same split as (1), lighter, but loses the Nx cache, `affected` and
   the author's familiar tooling.

The author also chose "core + Angular layer" over "core only" and "Angular-only library".

## 5. Packages

```
synapse-structures/                (Nx workspace, npm, MIT)
├─ packages/structures/            @synapse-engineering/structures
├─ packages/structures-angular/    @synapse-engineering/structures-angular
└─ docs/
```

### 5.1 `@synapse-engineering/structures` (core)

- Pure TypeScript, zero runtime dependencies, `sideEffects: false`.
- **ESM-only** output with `.d.ts`, built with tsup (*builder's call — see §8*). Node ≥ 22 can
  `require()` ESM, Angular is ESM.
- Single entry point with named exports; tree-shaking handles the rest.

**Catalogue (v1, agreed with the author)**

| Family | Structures |
|--------|------------|
| Linear | `Stack`, `Queue`, `Deque`, `LinkedList`, `DoublyLinkedList` |
| Heaps | `BinaryHeap`, `PriorityQueue` (comparator-based) |
| Trees | `BinarySearchTree`, `AVLTree` (self-balancing; *chosen over red-black: simpler, faster lookups*), `Trie`, `SegmentTree`, `FenwickTree` |
| Graphs | `Graph` (directed or undirected, weighted or not) |
| Sets & caches | `UnionFind` (disjoint set), `LRUCache` |

More structures can come later as minor releases.

**API conventions (my calls)**
- Generic over the element type (`Stack<T>`), with comparators `(a: T, b: T) => number` where
  order matters; a default comparator only for `number`/`string`.
- Every collection implements `Iterable<T>` and has `size`, `isEmpty()`, `clear()`, `toArray()`
  and a static `from(iterable, …)`.
- Reading from an empty structure (`pop`, `peek`, `dequeue`…) returns `undefined`, like
  `Array.prototype.pop`. Invalid arguments (out-of-range index, unknown vertex) throw a typed
  `RangeError` / custom error.
- All traversals are **iterative** and exposed as **generators**, so callers can stop early with
  `break` and large inputs don't blow the stack.
- **Change notification:** every mutable structure exposes `subscribe(listener): () => void`,
  called once after each mutation. This is the hook the Angular layer uses; it costs one
  array check per mutation when nobody listens.

**Traversals and algorithms**
- Trees: `preOrder()`, `inOrder()`, `postOrder()`, `levelOrder()` (BFS).
- Graph: `dfs(start)`, `bfs(start)` generators, plus `topologicalSort()`, `hasCycle()`,
  `connectedComponents()`, `shortestPath(from, to)` (BFS, unweighted) and `dijkstra(from)`
  (weighted, built on `PriorityQueue`).
- Vertices are identified by a key `K` (`Graph<K, E = undefined>`), with optional edge data `E`
  (weight, label).

### 5.2 `@synapse-engineering/structures-angular`

- Built with ng-packagr (Angular Package Format). Peers: `@angular/core` and
  `@synapse-engineering/structures`.
- Uses no decorators and no DI. It only uses the signal primitives.
- `reactive(structure)` wraps any core structure and returns:
  - `version: Signal<number>`, bumped on each mutation through `subscribe`;
  - `select(fn)`, a `computed` derived from the structure (`select(s => s.size)`,
    `select(s => [...s])`);
  - `destroy()`, also called automatically when created in an injection context
    (`DestroyRef`).
- A few typed helpers for common cases (`size`, `items`).

## 6. Quality, CI and release

- **Tests:** Vitest for both packages. For Angular, use Angular's native Vitest runner if it
  covers ng-packagr libraries, otherwise `@analogjs/vitest-angular` (*builder's call*).
  Property-based tests with `fast-check` for invariants (AVL balance, heap order, BST order,
  union-find). Coverage target ≥ 90% lines/branches on the core.
- Tests must check behaviour, not just outputs: `subscribe` listeners called exactly once per
  mutation and never on reads, generators lazy (stop after `break`), errors thrown on invalid
  input, edge cases (empty, single element, duplicates, cycles, disconnected graphs).
- **Lint/format:** ESLint (flat config, typescript-eslint strict) + Prettier.
- **Performance:** documented complexity (Big-O) for every operation, and `vitest bench` on the
  hot paths (heap, AVL, graph traversal).
- **Docs:** README per package (install, examples, complexity table), TypeDoc API reference
  published to GitHub Pages.
- **CI (GitHub Actions):** `nx affected -t lint test build` on PRs; release workflow with
  `nx release` (conventional commits, independent versions, changelogs) and npm **trusted
  publishing** (OIDC) with provenance. No long-lived npm token, since npm is deprecating 2FA-bypass
  tokens.
- **Security:** zero runtime deps in the core; Dependabot; no secrets in the repo.

## 7. Where it lives

`C:\Dev\angularapps\synapse-structures`, a new git repository. The GitHub remote is to be
created by the author.

## 8. Contract details (settled after review — my calls)

**Change notification**
- One notification per public mutating call that actually changes state, whatever happens
  internally (AVL rotations, `addEdge` creating vertices, `clear()`).
- No-ops do not notify (removing an absent key, `clear()` on an empty structure, re-inserting an
  existing set key with the same value).
- `LRUCache.get` reorders, so it **is** a mutation and notifies. `LRUCache.peek` reads without
  reordering and does not notify.
- `from()` builds the structure before any listener exists, so nothing is notified.

**Mutation during iteration:** fail fast. Each structure keeps an internal modification counter.
Live generators check it and throw `ConcurrentModificationError` if the structure changed. This
is safe for Angular, because `computed` evaluates synchronously.

**Keys and equality:** `Map` semantics (SameValueZero), so objects are compared by reference. There
is no custom hasher in v1. `BinarySearchTree` and `AVLTree` are sorted sets: an element equal per
the comparator is not inserted again (`add` returns `false`). `Trie` stores strings only.

**Graph**
- Self-loops are allowed. Parallel edges are not: `addEdge` on an existing edge replaces its data.
- Weighted algorithms take `weight?: (edge: E) => number`. The argument is optional only when `E`
  extends `number`, which overloads enforce. Negative weights throw.
- `hasCycle()` works for directed and undirected graphs. `topologicalSort()` requires a directed
  acyclic graph and throws otherwise.
- `shortestPath(from, to)` returns `K[] | undefined`. `dijkstra(from)` returns
  `{ distances: Map<K, number>, previous: Map<K, K> }` plus `pathTo(to): K[] | undefined`.
  Unreachable vertices are absent from `distances`.

**Less common structures**
- `SegmentTree<T>(values, combine, identity)`: point update and range query on half-open
  `[start, end)` ranges. There is no lazy range update in v1.
- `FenwickTree`: numbers only, 0-indexed public API, with `add(i, delta)`, `prefixSum(i)` and
  `rangeSum(start, end)`.
- `UnionFind<K>`: arbitrary keys, path compression and union by rank.
- `Trie`: `insert`, `has`, `delete`, `hasPrefix`, and a `withPrefix(prefix)` generator.
- `LRUCache<K, V>(capacity, { onEvict? })`: no TTL. It iterates `[K, V]` from most to least
  recently used.
- `Iterable` order: insertion order for linear structures and `Graph` vertices, sorted order for
  trees, value order by index for `SegmentTree` and `FenwickTree`, and arbitrary order for heaps
  (`toSortedArray()` exists).

**Angular `reactive()`:** returns `{ structure, version, select, size, items, destroy }`.
- `select(fn, { equal? })` wraps `computed`.
- The layer is zoneless-compatible.
- Outside an injection context, the caller must call `destroy()`. The docs say so.

**Targets (author's decision):** Angular 22 only. The core compiles to ES2022, and
`structures-angular` peers on `@angular/core ^22.0.0`. The author's older apps (Angular 8–14)
are out of scope. Node ≥ 22.22. The repository is public from day one, under the MIT license. Core
coverage ≥ 90% is a CI gate that fails the build.

## 9. Metrics (added 2026-12-01, approved by the author)

**Why:** to quickly see which structure suits a given task, by measuring real workloads.

**Where:** a subpath entry, `@synapse-engineering/structures/metrics`. It is tree-shaken away when
unused.

**Core hook:** `Observable` holds an optional internal probe. Structures report events at their
key points:

| Event | Emitted when |
|-------|--------------|
| `compare` | a comparator call |
| `rotation` | an AVL rotation |
| `resize` | a buffer is reallocated |
| `visit` | a node or vertex is yielded or expanded by a traversal or algorithm |

When no probe is attached, the hook costs one `undefined` check. The probe is attached only
through the metrics entry. It is not part of the public core API.

**`instrument(structure)`:**
- Returns a proxy, with the same type plus a `metrics` property.
- Per public method, it records call count, total, average and p95 time. p95 comes from a bounded
  reservoir of 1 024 samples.
- It also records the probe counters.
- `metrics.report()` returns a plain object, and `metrics.reset()` clears it.
- Methods run with `this` bound to the real target, so `#private` fields work.

**`compareStructures(workload, candidates, options?)`:**
- Runs the same `workload.run(structure, rng)` on every candidate factory.
- Defaults: 1 warm-up run and 5 measured runs. It reports the median time and the counters.
- A seeded RNG (`createRng(seed)`) makes runs reproducible.
- Returns results plus a `toTable()` string.

Timings are indicative, because JavaScript timers are noisy. Counters are the reliable basis for
comparison, and the docs say so.

**Not in v1:** decorators (they would cost something even when unused, and can't be toggled
from an app), and Angular-specific metrics UI.

## 10. Left to the builder

- Core bundler (tsup vs `@nx/js:tsc`/Vite library mode), as long as the output is ESM + `.d.ts`.
- Internal representation of each structure (arrays vs nodes, adjacency map, etc.).
- Exact error class names and folder layout inside each package.
- Angular test runner (see §6).
