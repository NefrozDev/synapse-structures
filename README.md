# Synapse Structures

[![CI status](https://github.com/NefrozDev/synapse-structures/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NefrozDev/synapse-structures/actions/workflows/ci.yml)
[![npm version of @synapse-engineering/structures](https://img.shields.io/npm/v/@synapse-engineering/structures?label=structures)](https://www.npmjs.com/package/@synapse-engineering/structures)
[![npm version of @synapse-engineering/structures-angular](https://img.shields.io/npm/v/@synapse-engineering/structures-angular?label=structures-angular)](https://www.npmjs.com/package/@synapse-engineering/structures-angular)
[![API reference](https://img.shields.io/badge/docs-TypeDoc-blue)](https://nefrozdev.github.io/synapse-structures/)
[![MIT license](https://img.shields.io/github/license/NefrozDev/synapse-structures)](LICENSE)

Data structures and graph algorithms for TypeScript, plus an Angular signals layer.

| Package                                                                  | Description                                                             |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| [`@synapse-engineering/structures`](packages/structures)                 | Pure TypeScript data structures, zero runtime dependencies, ESM-only    |
| [`@synapse-engineering/structures-angular`](packages/structures-angular) | `reactive()` signal wrapper for Angular 22 (standalone, zoneless-ready) |

## What is inside

- **Linear:** `Stack`, `Queue`, `Deque`, `LinkedList`, `DoublyLinkedList`
- **Heaps:** `BinaryHeap`, `PriorityQueue`
- **Trees:** `BinarySearchTree`, `AVLTree`, `Trie`, `SegmentTree`, `FenwickTree`
- **Sets and caches:** `UnionFind`, `LRUCache`
- **Graphs:** `Graph` (directed or undirected, weighted or not) with DFS, BFS, Dijkstra, shortest path, topological sort, cycle detection and connected components
- **Metrics:** `instrument()` and `compareStructures()` to measure which structure suits your workload

Every structure is observable, every traversal is a lazy iterative generator that fails fast on concurrent modification, and each operation has its Big-O documented in the [core README](packages/structures/README.md#catalogue-and-complexity).

## Quick look

```ts
import { AVLTree } from '@synapse-engineering/structures';

const tree = AVLTree.from([5, 1, 9, 3]);
console.log([...tree]); // [1, 3, 5, 9]
console.log(tree.floor(4)); // 3
```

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
```

In Angular, `reactive(new Queue<string>())` gives you `size()` and `items()` signals for an `OnPush` component: see the [Angular package](packages/structures-angular/README.md#quick-start).

## Requirements

- Node.js >= 22.22
- Angular 22 for `structures-angular` (older versions are not supported)
- ESM-only packages

## Documentation

- [Core package: install, conventions, complexity tables, graphs, metrics](packages/structures/README.md)
- [Angular package: `reactive()`, destroy contract](packages/structures-angular/README.md)
- [API reference](https://nefrozdev.github.io/synapse-structures/) (TypeDoc, built from `main`; locally: `npx nx run structures:docs`, then open `dist/docs/index.html`)
- [Design spec](docs/superpowers/specs/2026-12-01-synapse-structures-design.md)

## Development

```sh
npm ci
npx nx run-many -t lint test build typecheck
npx nx run structures:docs     # TypeDoc, fails on undocumented exports
npx nx run structures:bench    # benchmarks, never run in CI
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT (c) 2026 Steven De Moor (Synapse Engineering)
