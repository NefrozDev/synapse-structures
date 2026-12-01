/**
 * Zero-dependency data structures and graph algorithms for TypeScript.
 *
 * Every mutable structure notifies subscribers once per call that changes state, and every
 * traversal is a fail-fast generator.
 *
 * @packageDocumentation
 * @module @synapse-engineering/structures
 */
export { Observable } from './core/observable';
export type { Listener } from './core/observable';
export type { Collection } from './core/collection';
export type { Comparator, ComparatorArgs } from './core/compare';
export { defaultCompare } from './core/compare';
export { ConcurrentModificationError, GraphError } from './core/errors';
export { Deque } from './linear/deque';
export { Queue } from './linear/queue';
export { Stack } from './linear/stack';
export { LinkedList } from './linear/linked-list';
export { DoublyLinkedList } from './linear/doubly-linked-list';
export { BinaryHeap } from './heap/binary-heap';
export { PriorityQueue } from './heap/priority-queue';
export { BinarySearchTree } from './tree/binary-search-tree';
export { AVLTree } from './tree/avl-tree';
export { Trie } from './tree/trie';
export { SegmentTree } from './range/segment-tree';
export { FenwickTree } from './range/fenwick-tree';
export { UnionFind } from './sets/union-find';
export { LRUCache } from './sets/lru-cache';
export type { LRUCacheOptions } from './sets/lru-cache';
export { Graph } from './graph/graph';
export type { GraphOptions } from './graph/graph';
export type { DijkstraResult } from './graph/algorithms';
