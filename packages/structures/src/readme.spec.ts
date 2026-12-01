/**
 * Keeps packages/structures/README.md and the root README honest. Every ```ts block of both must appear here,
 * verbatim (modulo whitespace), inside a test that runs it and checks the results shown in its
 * comments. The last test fails when a README block has no counterpart in this file.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AVLTree,
  BinaryHeap,
  BinarySearchTree,
  ConcurrentModificationError,
  Deque,
  DoublyLinkedList,
  FenwickTree,
  Graph,
  LinkedList,
  LRUCache,
  PriorityQueue,
  Queue,
  SegmentTree,
  Stack,
  Trie,
  UnionFind,
} from './index';
import { compareStructures, instrument, type Workload } from './metrics';

const readme = readFileSync(
  fileURLToPath(new URL('../README.md', import.meta.url)),
  'utf8',
);
const rootReadme = readFileSync(
  fileURLToPath(new URL('../../../README.md', import.meta.url)),
  'utf8',
);
const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');

// The README's compareStructures example runs 2 000 sorted inserts into an
// unbalanced BST (~2M comparisons) six times; with coverage on a CI runner that
// exceeds Vitest's 5 s default.
const COMPARE_TIMEOUT_MS = 30_000;

let logs: unknown[];

beforeEach(() => {
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((value: unknown) => {
    logs.push(value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('README examples', () => {
  it('quick start', () => {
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

    expect(logs).toEqual([2, 1, [1, 3, 5, 9], 3, 'fix bug']);
  });

  it('notifies once per change and fails fast', () => {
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

    expect(logs).toEqual(['size is now 1', 'size is now 0', true]);
    expect(list.size).toBe(4);
  });

  it('LRU cache, trie, range queries and union-find', () => {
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

    expect(logs).toEqual([
      'evicted b',
      [
        ['c', 3],
        ['a', 1],
      ],
      true,
      ['car', 'card', 'care'],
      6,
      14,
      2,
      5,
      false,
      true,
    ]);
  });

  it('graph traversals', () => {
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

    expect(logs).toEqual([
      ['A', 'B', 'C', 'D', 'E'],
      ['A', 'B', 'D', 'C', 'E'],
      ['A', 'B', 'D', 'E'],
    ]);
  });

  it('dijkstra', () => {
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

    expect(logs).toEqual([
      735,
      ['Paris', 'Dijon', 'Lyon', 'Marseille'],
      ['Paris'],
      12,
    ]);
  });

  it('other graph algorithms', () => {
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

    expect(logs).toEqual([
      ['install', 'compile', 'test', 'package'],
      false,
      true,
      1,
    ]);
  });

  it('instrument', () => {
    const tree = instrument(new AVLTree<number>());
    for (let i = 0; i < 1000; i++) tree.add(i); // sorted input forces rotations
    tree.has(500);

    const { methods, counters } = tree.metrics.report();
    console.log(methods['add']?.calls); // 1000
    console.log(counters.rotation); // 990
    console.log(counters.compare > 1000); // true
    tree.metrics.reset();

    expect(logs).toEqual([1000, 990, true]);
    expect(tree.metrics.report().counters.compare).toBe(0);
    expect(tree.size).toBe(1000);
  });

  it(
    'compareStructures',
    () => {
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

      const [avl, bst] = comparison.results;
      expect(avl?.counters.rotation).toBeGreaterThan(0);
      expect(bst?.counters.rotation).toBe(0);
      expect(avl?.counters.compare).toBeLessThan(bst?.counters.compare ?? 0);
      expect(logs).toHaveLength(1);
    },
    COMPARE_TIMEOUT_MS,
  );
});

describe('README conventions', () => {
  it('lists exactly the structures that have a static from(iterable)', () => {
    const withFrom = {
      Stack,
      Queue,
      Deque,
      LinkedList,
      DoublyLinkedList,
      BinaryHeap,
      PriorityQueue,
      BinarySearchTree,
      AVLTree,
      Trie,
      UnionFind,
    };
    for (const [name, type] of Object.entries(withFrom)) {
      expect(type.from([]).size, name).toBe(0);
    }
    expect(LRUCache.from(2, [['a', 1]]).toArray()).toEqual([['a', 1]]);
    for (const type of [Graph, SegmentTree, FenwickTree]) {
      expect('from' in type, type.name).toBe(false);
    }
  });

  it('documents out-of-range index reads as undefined, and insertAt as throwing', () => {
    for (const list of [
      Deque.from([1, 2]),
      LinkedList.from([1, 2]),
      DoublyLinkedList.from([1, 2]),
    ]) {
      for (const i of [2, -1, 0.5]) expect(list.at(i)).toBeUndefined();
    }
    for (const list of [
      LinkedList.from([1, 2]),
      DoublyLinkedList.from([1, 2]),
    ]) {
      const listener = vi.fn();
      list.subscribe(listener);
      for (const i of [2, -1, 0.5]) expect(list.removeAt(i)).toBeUndefined();
      expect(listener).not.toHaveBeenCalled();
      expect(() => list.insertAt(3, 0)).toThrow(RangeError);
      expect(() => list.insertAt(-1, 0)).toThrow(RangeError);
    }
    expect(() => new SegmentTree([1], Math.min, Infinity).get(1)).toThrow(
      RangeError,
    );
    expect(() => new FenwickTree([1]).get(-1)).toThrow(RangeError);
  });
});

describe('README sync', () => {
  // Whitespace and trailing commas are ignored: Prettier wraps README and spec code differently.
  const squash = (code: string): string =>
    code.replace(/\s+/g, '').replace(/,([)\]}])/g, '$1');
  const body = (block: string): string =>
    block.replace(/^import[\s\S]*?from\s+'[^']+';\n/gm, '');
  const blocks = (markdown: string, lang: string): string[] =>
    [
      ...markdown.matchAll(
        new RegExp('```' + lang + '\\n([\\s\\S]*?)```', 'g'),
      ),
    ].map((match) => match[1] as string);
  const importedNames = (code: string, from: string): string[] =>
    [
      ...code.matchAll(
        new RegExp(`import (?:type )?\\{([^}]*)\\} from '${from}'`, 'g'),
      ),
    ].flatMap((match) =>
      (match[1] as string)
        .split(',')
        .map((name) => name.replace(/^\s*type\s+/, '').trim())
        .filter(Boolean),
    );

  it('has a README with TypeScript examples to check', () => {
    expect(blocks(readme, 'ts').length).toBeGreaterThan(5);
  });

  it('has every README example in this file, verbatim', () => {
    const haystack = squash(self);
    const missing = [...blocks(readme, 'ts'), ...blocks(rootReadme, 'ts')]
      .map(body)
      .filter((code) => !haystack.includes(squash(code)));
    expect(missing).toEqual([]);
  });

  it('only imports names that this file also imports from the real sources', () => {
    const pairs = [
      ['@synapse-engineering/structures', './index'],
      ['@synapse-engineering/structures/metrics', './metrics'],
    ] as const;
    const code = blocks(readme, 'ts').join('\n');
    for (const [published, local] of pairs) {
      const known = new Set(importedNames(self, local));
      const unknown = importedNames(code, published).filter(
        (name) => !known.has(name),
      );
      expect(unknown).toEqual([]);
    }
  });

  it(
    'shows the compareStructures table with the real counters',
    () => {
      const table = blocks(readme, 'text').find((block) =>
        block.startsWith('candidate'),
      );
      expect(table).toBeDefined();

      const run = (set: AVLTree<number> | BinarySearchTree<number>): void => {
        for (let i = 0; i < 2000; i++) set.add(i);
        for (let i = 0; i < 2000; i++) set.has(i);
      };
      const actual = compareStructures(
        { name: 'ascending inserts', run },
        {
          AVLTree: () => new AVLTree<number>(),
          BinarySearchTree: () => new BinarySearchTree<number>(),
        },
      ).toTable();

      // The timing column varies from run to run: compare the counter columns only.
      const withoutTiming = (text: string): string[] =>
        text
          .trim()
          .split('\n')
          .filter((line) => !line.startsWith('-'))
          .map((line) =>
            line
              .split('|')
              .filter((_, i) => i !== 1)
              .join('|'),
          )
          .map((line) => line.replace(/\s+/g, ' ').trim());
      expect(withoutTiming(table as string)).toEqual(withoutTiming(actual));
    },
    COMPARE_TIMEOUT_MS,
  );
});
