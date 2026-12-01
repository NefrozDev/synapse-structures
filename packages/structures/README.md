# @synapse-engineering/structures

[![npm version](https://img.shields.io/npm/v/@synapse-engineering/structures)](https://www.npmjs.com/package/@synapse-engineering/structures)
[![CI status](https://github.com/NefrozDev/synapse-structures/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NefrozDev/synapse-structures/actions/workflows/ci.yml)
[![API reference](https://img.shields.io/badge/docs-TypeDoc-blue)](https://nefrozdev.github.io/synapse-structures/)

Data structures and graph algorithms for TypeScript, with **zero runtime dependencies**.

- Stack, queue, deque, linked lists, heap, priority queue, BST, AVL tree, trie, segment tree, Fenwick tree, union-find, LRU cache and a graph with DFS, BFS, Dijkstra and more.
- Strict generics, no `any` in the public types, `sideEffects: false` (tree-shakeable).
- Every mutable structure is **observable**: subscribe once, get one notification per change. This is what powers [`@synapse-engineering/structures-angular`](../structures-angular/README.md).
- Every traversal is a lazy, **iterative generator** that fails fast if the structure changes underneath it. Nothing recurses over your data, so even a fully degenerate tree cannot overflow the call stack.
- An optional [`/metrics`](#metrics) entry measures real workloads, so you can pick a structure with numbers instead of guesses.

## Requirements

- **Node.js >= 22.22** (the library itself only needs ES2022).
- **ESM-only.** Use `import`. Node >= 22 can also `require()` an ES module synchronously.
- TypeScript is optional but recommended; declarations are included. The repository builds with TypeScript 6.0.

## Install

```sh
npm install @synapse-engineering/structures
```

## Quick start

```ts
import { AVLTree, PriorityQueue, Stack } from '@synapse-engineering/structures';

const stack = new Stack<number>();
stack.push(1);
stack.push(2);
console.log(stack.pop()); // 2
console.log(stack.peek()); // 1

const tree = AVLTree.from([5, 1, 9, 3]);
console.log([...tree]); // [1, 3, 5, 9]
console.log(tree.floor(4)); // 3

const tasks = new PriorityQueue<{ name: string; priority: number }>(
  (a, b) => a.priority - b.priority,
);
tasks.enqueue({ name: 'write docs', priority: 2 });
tasks.enqueue({ name: 'fix bug', priority: 1 });
console.log(tasks.dequeue()?.name); // fix bug
```

## Conventions

Every structure follows the same rules, so you learn them once.

- **Shared API.** Every structure is iterable and has a `size`. All but the fixed-size `SegmentTree` and `FenwickTree` also have `isEmpty()`, `clear()` and `toArray()`. Most have a static `from(iterable, ...)`: `Stack`, `Queue`, `Deque`, `LinkedList`, `DoublyLinkedList`, `BinaryHeap`, `PriorityQueue`, `BinarySearchTree`, `AVLTree`, `Trie` and `UnionFind`. The exceptions: `LRUCache.from(capacity, entries)` takes its capacity first, `SegmentTree` and `FenwickTree` take their values in the constructor, and `Graph` has no `from()` (build it with `addEdge`). `from()` never notifies, because nobody can be listening yet.
- **Empty reads return `undefined`**, like `Array#pop`: `pop()`, `peek()`, `dequeue()`, `min()`... So do out-of-range index reads on the sequences: `at(i)` of `Deque`, `LinkedList` and `DoublyLinkedList`, and `removeAt(i)` of both linked lists, return `undefined` (and change nothing) when `i` is not an integer in `[0, size)`, like `Array#at` past the end. Negative indexes do not count from the end, though: they are out of range too.
- **Invalid arguments throw.** `RangeError` for an out-of-range `insertAt(i, v)` (valid: `0 <= i <= size`), an out-of-range index or range of `SegmentTree` and `FenwickTree`, or an invalid capacity or size. `GraphError` for an unknown vertex, a negative weight or a cycle in a topological sort.
- **Change notification.** `subscribe(listener)` returns an idempotent unsubscribe function. A listener runs once after each public call that actually changes state. No-ops and reads never notify. The one exception is `LRUCache#get`: a hit reorders the cache, so it notifies, unless the entry already was the most recent one. Likewise, `LRUCache#set` of the most recent key with the value it already holds is a no-op.
- **Fail-fast iteration.** Iterators and traversals are generators. If the structure changed after you created the generator, its next `next()` throws `ConcurrentModificationError`. Breaking out of a loop early is always fine.
- **Equality.** Keys, vertices and `remove(value)` use `Map` semantics (SameValueZero): objects compare by reference and `NaN` equals `NaN`. Sorted structures use your comparator instead.
- **Comparators** are `(a, b) => number`. They are optional only when the elements are numbers or strings, which are then ordered by `<` and `>`. For any other element type the compiler requires one (see `ComparatorArgs`), so `new AVLTree<{ id: number }>()` does not compile.

```ts
import {
  ConcurrentModificationError,
  LinkedList,
  Stack,
} from '@synapse-engineering/structures';

const stack = new Stack<number>();
const unsubscribe = stack.subscribe(() => {
  console.log(`size is now ${stack.size}`);
});
stack.push(1); // size is now 1
stack.pop(); // size is now 0
stack.pop(); // nothing: popping an empty stack changes nothing
unsubscribe();
stack.push(2); // nothing: no listener left

const list = LinkedList.from(['a', 'b', 'c']);
try {
  for (const item of list) list.append(item);
} catch (error) {
  console.log(error instanceof ConcurrentModificationError); // true
}
```

Listeners that throw do not stop the others: every listener runs, then the error is rethrown (an `AggregateError` if several threw). The mutation itself is never rolled back.

## Catalogue and complexity

`n` is the number of elements. Every `from()` is O(n) unless the table says otherwise, and `size` and `isEmpty()` are always O(1). Iteration, `toArray()` and every traversal are O(n) in total, and lazy unless noted.

"O(1)\*" means amortized O(1): the backing array or ring buffer occasionally doubles.

### Linear

| Structure                       | Operation                                               | Time                                        |
| ------------------------------- | ------------------------------------------------------- | ------------------------------------------- |
| `Stack<T>` (LIFO)               | `push`                                                  | O(1)\*                                      |
|                                 | `pop`, `peek`                                           | O(1)                                        |
|                                 | `clear`                                                 | O(n)                                        |
| `Queue<T>` (FIFO)               | `enqueue`                                               | O(1)\*                                      |
|                                 | `dequeue`, `peek`, `clear`                              | O(1)                                        |
|                                 | iteration                                               | O(n) up front (takes a snapshot)            |
| `Deque<T>` (ring buffer)        | `pushBack`, `pushFront`                                 | O(1)\*                                      |
|                                 | `popFront`, `popBack`, `peekFront`, `peekBack`, `at(i)` | O(1)                                        |
|                                 | `clear`                                                 | O(1)                                        |
| `LinkedList<T>` (singly linked) | `append`, `prepend`, `clear`                            | O(1)                                        |
|                                 | `at(i)`, `insertAt(i, v)`, `removeAt(i)`                | O(i) (`insertAt` at either end is O(1))     |
|                                 | `remove(v)`, `indexOf(v)`, `reverse()`                  | O(n)                                        |
| `DoublyLinkedList<T>`           | `append`, `prepend`, `removeLast`, `clear`              | O(1)                                        |
|                                 | `at(i)`, `insertAt(i, v)`, `removeAt(i)`                | O(min(i, n - i)): walks from the nearer end |
|                                 | `remove(v)`, `indexOf(v)`, `reverse()`, `reversed()`    | O(n)                                        |

### Heaps

Both are min-heaps: the smallest element according to the comparator comes out first. Iteration is in heap order; `toSortedArray()` returns a sorted copy without changing the heap or notifying.

| Structure                      | Operation                    | Time                              |
| ------------------------------ | ---------------------------- | --------------------------------- |
| `BinaryHeap<T>`                | `push`, `pop`                | O(log n)                          |
|                                | `peek`, `clear`              | O(1)                              |
|                                | `from()` (bottom-up heapify) | O(n)                              |
|                                | `toSortedArray()`            | O(n log n)                        |
|                                | iteration, `toArray()`       | O(n), heap order, from a snapshot |
| `PriorityQueue<T>` (on a heap) | `enqueue`, `dequeue`         | O(log n)                          |
|                                | `peek`, `clear`              | O(1)                              |
|                                | `from()`                     | O(n)                              |
|                                | `toSortedArray()`            | O(n log n)                        |
|                                | iteration, `toArray()`       | O(n), heap order, from a snapshot |

### Trees

`BinarySearchTree` and `AVLTree` are **sorted sets**: `add` returns `false` when an equal element (per the comparator) is already there. `range(low, high)` lazily yields the elements with `low <= e < high` in order, skipping the subtrees outside the bounds; it throws `RangeError` when `low` sorts after `high`. `h` is the tree height and `k` the number of elements yielded.

| Structure                           | Operation                                                   | Time                                                                        |
| ----------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| `BinarySearchTree<T>` (unbalanced)  | `add`, `delete`, `has`, `floor`, `ceiling`, `min`, `max`    | O(h): O(log n) on random input, **O(n) worst case** (sorted input)          |
|                                     | `range(low, high)`                                          | O(h + k)                                                                    |
|                                     | `height()`                                                  | O(n)                                                                        |
|                                     | `from()`                                                    | O(n h)                                                                      |
|                                     | `clear`                                                     | O(1)                                                                        |
| `AVLTree<T>` (self-balancing)       | `add`, `delete`, `has`, `floor`, `ceiling`, `min`, `max`    | O(log n)                                                                    |
|                                     | `range(low, high)`                                          | O(log n + k)                                                                |
|                                     | `height()`                                                  | O(1)                                                                        |
|                                     | `from()`                                                    | O(n log n)                                                                  |
|                                     | `clear`                                                     | O(1)                                                                        |
| both trees                          | `preOrder`, `inOrder`, `postOrder`, `levelOrder`            | O(n) in total; O(h) extra memory (O(width) for `levelOrder`)                |
| `Trie` (strings)                    | `insert`, `has`, `hasPrefix`, `delete`                      | O(L), `L` being the length of the argument in code points                   |
|                                     | `withPrefix(p)`                                             | O(L) to reach the prefix, then lazy; each expanded node sorts its children  |
|                                     | `clear`                                                     | O(1)                                                                        |
| `SegmentTree<T>` (fixed size)       | constructor                                                 | O(n)                                                                        |
|                                     | `get(i)`                                                    | O(1)                                                                        |
|                                     | `update(i, v)`, `query(start, end)`                         | O(log n)                                                                    |
| `FenwickTree` (numbers, fixed size) | constructor                                                 | O(n)                                                                        |
|                                     | `add(i, delta)`, `prefixSum(i)`, `rangeSum(a, b)`, `get(i)` | O(log n)                                                                    |
|                                     | iteration                                                   | O(n) time **and** memory up front: the raw values are rebuilt from the tree |

Notes on the trees:

- Pick `AVLTree` unless you know your input is random: a plain `BinarySearchTree` degenerates into a linked list on sorted input. The [`/metrics`](#metrics) example below shows the difference in numbers.
- `SegmentTree` and `FenwickTree` have a **fixed size**, a 0-indexed API and half-open `[start, end)` ranges (`FenwickTree#prefixSum(i)` is inclusive: it sums `[0, i]`). `SegmentTree` takes any associative `combine` with its `identity`; it does not need to be commutative. There is no lazy range update.
- `Trie` compares by Unicode **code points**, so `é` and an emoji are one step each. It does **no Unicode normalization**: `'é'` written as one code point and as `e` + combining accent are different words. Normalize to NFC yourself (`word.normalize('NFC')`) if your input can mix both. `hasPrefix('')` is always `true`, even on an empty trie. Words come out in code point order, a word before its extensions.

### Sets, caches and graphs

`V` is the number of vertices and `E` the number of edges.

| Structure                     | Operation                                                                          | Time                                |
| ----------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------- |
| `UnionFind<K>`                | `add`                                                                              | O(1)                                |
|                               | `union`, `find`, `connected`                                                       | amortized O(α(n)), practically O(1) |
|                               | `sets()`                                                                           | O(n α(n))                           |
|                               | `clear`                                                                            | O(n)                                |
| `LRUCache<K, V>`              | `get`, `set` (evictions included), `peek`, `has`, `delete`                         | O(1)                                |
|                               | `clear`                                                                            | O(n)                                |
| `Graph<K, E>` (adjacency map) | `addVertex`, `addEdge`, `removeEdge`, `hasVertex`, `hasEdge`, `getEdge`            | O(1)                                |
|                               | `removeVertex(v)`                                                                  | O(degree of v)                      |
|                               | `neighbors(v)`                                                                     | O(degree of v)                      |
|                               | `vertices()`                                                                       | O(V)                                |
|                               | `edges()`                                                                          | O(V + E)                            |
|                               | `dfs`, `bfs`, `hasCycle`, `topologicalSort`, `connectedComponents`, `shortestPath` | O(V + E)                            |
|                               | `dijkstra`                                                                         | O((V + E) log V)                    |
|                               | `clear`                                                                            | O(V)                                |

Notes:

- `UnionFind` accepts any key. `find` never inserts and never notifies, even though it compresses paths internally. `union` adds unknown keys first.
- `LRUCache(capacity, { onEvict })` has no TTL and iterates `[key, value]` from the most to the least recently used entry. `onEvict` is not called by `delete` or `clear`.
- A `Graph` is undirected unless you pass `{ directed: true }`. Self-loops are allowed, parallel edges are not (adding an existing edge replaces its data). Vertices are identified by `Map` semantics, so two equal-looking objects are two vertices.
- Memory is O(V + E) for the graph, O(n) for every other structure.

### Other examples

```ts
import {
  FenwickTree,
  LRUCache,
  SegmentTree,
  Trie,
  UnionFind,
} from '@synapse-engineering/structures';

const cache = new LRUCache<string, number>(2, {
  onEvict: (key) => console.log(`evicted ${key}`),
});
cache.set('a', 1);
cache.set('b', 2);
cache.get('a'); // 'a' becomes the most recently used
cache.set('c', 3); // evicted b
console.log([...cache]); // [['c', 3], ['a', 1]]

const words = Trie.from(['car', 'card', 'care', 'cat']);
console.log(words.hasPrefix('ca')); // true
console.log([...words.withPrefix('car')]); // ['car', 'card', 'care']

const sums = new FenwickTree([3, 1, 4, 1, 5]);
console.log(sums.rangeSum(1, 4)); // 6
sums.add(0, 10);
console.log(sums.prefixSum(1)); // 14

const minimums = new SegmentTree([5, 2, 8, 1], Math.min, Infinity);
console.log(minimums.query(0, 3)); // 2
minimums.update(1, 9);
console.log(minimums.query(0, 3)); // 5

const groups = new UnionFind<string>();
groups.union('a', 'b');
groups.union('c', 'd');
console.log(groups.connected('a', 'c')); // false
groups.union('b', 'c');
console.log(groups.connected('a', 'd')); // true
```

## Graphs

`Graph<K, E>` identifies vertices by a key `K`, and carries an optional edge payload `E` (a weight, a label...). With the default `E = undefined`, `addEdge(a, b)` takes no payload. Missing vertices are created by `addEdge`.

### DFS, BFS and shortest path

`dfs` and `bfs` are lazy generators, in neighbor insertion order. An unknown start vertex throws `GraphError` immediately, not on the first `next()`.

```ts
import { Graph } from '@synapse-engineering/structures';

const graph = new Graph<string>(); // undirected, no edge data
graph.addEdge('A', 'B');
graph.addEdge('A', 'C');
graph.addEdge('B', 'D');
graph.addEdge('C', 'D');
graph.addEdge('D', 'E');

console.log([...graph.bfs('A')]); // ['A', 'B', 'C', 'D', 'E']
console.log([...graph.dfs('A')]); // ['A', 'B', 'D', 'C', 'E']
console.log(graph.shortestPath('A', 'E')); // ['A', 'B', 'D', 'E']

for (const vertex of graph.bfs('A')) {
  if (vertex === 'C') break; // generators are lazy: stop whenever you like
}
```

`shortestPath(from, to)` counts edges (BFS) and returns `undefined` when `to` is unreachable.

### Dijkstra

`dijkstra(from)` returns `{ distances, previous, pathTo(to) }`. Unreachable vertices are absent from `distances`. When the edge data are numbers they are the weights; otherwise pass a function that reads the weight. Weights must be finite and non-negative, or `GraphError` is thrown.

```ts
import { Graph } from '@synapse-engineering/structures';

const roads = new Graph<string, number>({ directed: true });
roads.addEdge('Paris', 'Lyon', 465);
roads.addEdge('Paris', 'Dijon', 300);
roads.addEdge('Dijon', 'Lyon', 120);
roads.addEdge('Lyon', 'Marseille', 315);

const result = roads.dijkstra('Paris'); // edge data are the weights
console.log(result.distances.get('Marseille')); // 735
console.log(result.pathTo('Marseille')); // ['Paris', 'Dijon', 'Lyon', 'Marseille']
console.log(result.pathTo('Paris')); // ['Paris']

// With richer edge data, say how to read the weight:
const trips = new Graph<string, { km: number }>({ directed: true });
trips.addEdge('A', 'B', { km: 12 });
console.log(trips.dijkstra('A', (edge) => edge.km).distances.get('B')); // 12
```

### Cycles, ordering and components

```ts
import { Graph } from '@synapse-engineering/structures';

const build = new Graph<string>({ directed: true });
build.addEdge('install', 'compile');
build.addEdge('compile', 'test');
build.addEdge('compile', 'package');
build.addEdge('test', 'package');

console.log(build.topologicalSort()); // ['install', 'compile', 'test', 'package']
console.log(build.hasCycle()); // false
build.addEdge('package', 'install');
console.log(build.hasCycle()); // true
console.log(build.connectedComponents().length); // 1
```

- `topologicalSort()` needs a directed acyclic graph and throws `GraphError` otherwise. Ties are resolved deterministically (Kahn's algorithm, in vertex insertion order).
- `hasCycle()` works for directed and undirected graphs.
- `connectedComponents()` treats directed graphs as undirected (weakly connected components).

## Metrics

The `/metrics` entry answers "which structure suits my task?" with measurements. It is a separate import, so it costs nothing when you do not use it, and a structure that nobody instruments only pays one `undefined` check each time it would count an event.

**Counters are reliable, timings are indicative.** The probe counts work the structure actually does, and the counts are deterministic for a given workload:

| Counter    | Counted when                                                                    |
| ---------- | ------------------------------------------------------------------------------- |
| `compare`  | a comparator is called                                                          |
| `rotation` | an AVL tree rotates                                                             |
| `resize`   | a buffer is reallocated (deque and queue)                                       |
| `visit`    | a node or vertex is yielded by a traversal or expanded by a search or algorithm |

The `visit` rule in detail, the same for every structure:

- **Traversals count each node or vertex they yield**: the tree orders (`inOrder`, `preOrder`, `postOrder`, `levelOrder`, so also the default iteration of `BinarySearchTree` and `AVLTree`), `Trie` iteration and `withPrefix` (one visit per expanded trie node), and `Graph#dfs` and `Graph#bfs`.
- **Searches and algorithms count each node or vertex they expand**, that is, whose value, children or neighbors they examine: tree lookups (`has`, `floor`, `ceiling`, `min`, `max`, `range`, and the descents of `add` and `delete`), `Trie` walks, linked-list walks (`at`, `indexOf`, `remove`, `insertAt`, `removeAt`), `UnionFind` parent chains, the segment and Fenwick tree nodes that updates and queries touch, and the graph algorithms (`hasCycle`, `topologicalSort`, `connectedComponents`, `shortestPath`, `dijkstra`).
- **Plain iteration does not count**: the default iteration of the sequences, heaps, `LRUCache`, `UnionFind` and the range trees, and `Graph#vertices`, `Graph#edges`, `Graph#neighbors` and the default `Graph` iteration. These only read storage in order; nothing is searched.

JavaScript timers are noisy, so treat milliseconds as a rough indication and compare counters first.

### `instrument(structure)`

Wraps a structure in a proxy with the same type plus a `metrics` property. It records, per method, the number of calls and the total, average and p95 time (p95 comes from a bounded reservoir of 1 024 samples), plus the probe counters.

```ts
import { AVLTree } from '@synapse-engineering/structures';
import { instrument } from '@synapse-engineering/structures/metrics';

const tree = instrument(new AVLTree<number>());
for (let i = 0; i < 1000; i++) tree.add(i); // sorted input forces rotations
tree.has(500);

const { methods, counters } = tree.metrics.report();
console.log(methods['add']?.calls); // 1000
console.log(counters.rotation); // 990
console.log(counters.compare > 1000); // true
tree.metrics.reset();
```

`report()` returns a plain, deep-copied object; `reset()` zeroes everything. Things to know:

- Call methods **through the proxy**. Only those calls are timed. Methods run with `this` bound to the real structure.
- The proxy exposes `metrics`, but `'metrics' in proxy` is `false`, and it **shadows** a `metrics` member of the structure itself, if it has one.
- **One instrument per structure.** Instrumenting it again attaches a new probe, and the earlier recorder stops receiving counters.
- For generator methods and `[Symbol.iterator]`, only the call count is meaningful: the time covers creating the generator, not consuming it.
- Getters and setters pass through untimed.

### `compareStructures(workload, candidates, options?)`

Runs the same workload on every candidate and reports the median time and the counters, so you can see which structure does less work. Each run gets a **new** structure from its factory and a new `createRng(seed)`, so every candidate sees the same random sequence.

```ts
import { AVLTree, BinarySearchTree } from '@synapse-engineering/structures';
import {
  compareStructures,
  type Workload,
} from '@synapse-engineering/structures/metrics';

type SortedSet = AVLTree<number> | BinarySearchTree<number>;

const ascendingInserts: Workload<SortedSet> = {
  name: 'ascending inserts',
  run(set) {
    for (let i = 0; i < 2000; i++) set.add(i);
    for (let i = 0; i < 2000; i++) set.has(i);
  },
};

const comparison = compareStructures(ascendingInserts, {
  AVLTree: () => new AVLTree<number>(),
  BinarySearchTree: () => new BinarySearchTree<number>(),
});
console.log(comparison.toTable());
```

```text
candidate        | median ms | compare | rotation | resize |   visit
-----------------+-----------+---------+----------+--------+--------
AVLTree          |     2.627 |   39917 |     1989 |      0 |   39917
BinarySearchTree |   131.697 | 4000000 |        0 |      0 | 4000000
```

Sorted input turns the plain tree into a linked list: it makes about 100 times more comparisons, and expands as many more nodes (`visit`). The `compare` and `rotation` columns will be the same on your machine; `median ms` will not. `comparison.results` holds the same data as objects (`candidate`, `medianMs`, `counters`).

Options: `runs` (measured runs, default 5), `warmup` (unmeasured runs, default 1), `seed` (default 42) and `now` (a clock in milliseconds, to test your own workloads deterministically).

- **Factories must return a new structure on each call.** A shared instance would carry state from one run to the next, and its probe is detached after every run.
- Only `workload.run` is timed and counted, not the factory.
- Draw randomness from the `rng` argument only. `createRng(seed)` is exported too: a seeded generator returning values in `[0, 1)`.

## Writing your own structure

`Observable` is exported. Extend it, call `this.notify()` once per public call that really changes state, and iterate through `this.guard(iterable)` to get fail-fast generators. Your structure then works with `reactive()` from the Angular package and with the metrics entry.

## API reference

The full API is online at <https://nefrozdev.github.io/synapse-structures/>, generated with [TypeDoc](https://typedoc.org) from the `main` branch. To build it locally, from the repository root:

```sh
npx nx run structures:docs
```

The HTML ends up in `dist/docs`.

## Benchmarks

`packages/structures/bench` holds [`vitest bench`](https://vitest.dev/guide/benchmarking) files for the heap, the AVL tree and the graph, on 100 000 items. They are not part of CI:

```sh
npx nx run structures:bench
```

## License

MIT (c) 2026 Steven De Moor (Synapse Engineering)
