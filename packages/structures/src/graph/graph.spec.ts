import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { ConcurrentModificationError, GraphError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { adjacencyOf, Graph } from './graph';

/** A-B, A-C, B-D, C-D, D-E */
function fixture(directed = false): Graph<string> {
  const g = new Graph<string>({ directed });
  g.addEdge('A', 'B');
  g.addEdge('A', 'C');
  g.addEdge('B', 'D');
  g.addEdge('C', 'D');
  g.addEdge('D', 'E');
  return g;
}

describe('Graph', () => {
  describe('traversals', () => {
    it('dfs yields preorder with neighbors in insertion order', () => {
      expect([...fixture().dfs('A')]).toEqual(['A', 'B', 'D', 'C', 'E']);
    });

    it('bfs yields level order', () => {
      expect([...fixture().bfs('A')]).toEqual(['A', 'B', 'C', 'D', 'E']);
    });

    it('directed graphs are not traversed backwards', () => {
      const g = fixture(true);
      expect([...g.dfs('D')]).toEqual(['D', 'E']);
      expect([...g.bfs('D')]).toEqual(['D', 'E']);
      expect([...g.dfs('A')]).toEqual(['A', 'B', 'D', 'E', 'C']);
    });

    it('only reaches the component of the start vertex', () => {
      const g = fixture();
      g.addVertex('Z');
      expect([...g.dfs('Z')]).toEqual(['Z']);
      expect([...g.bfs('Z')]).toEqual(['Z']);
    });

    it('throws GraphError eagerly for an unknown start vertex', () => {
      const g = fixture();
      expect(() => g.dfs('missing')).toThrow(GraphError);
      expect(() => g.bfs('missing')).toThrow(GraphError);
    });

    it('dfs and bfs complete on a 100 000-vertex path without overflowing the stack', () => {
      const g = new Graph<number>();
      const n = 100_000;
      for (let i = 0; i < n - 1; i++) g.addEdge(i, i + 1);
      let last = -1;
      let count = 0;
      for (const v of g.dfs(0)) {
        last = v;
        count++;
      }
      expect([count, last]).toEqual([n, n - 1]);
      count = 0;
      for (const v of g.bfs(n - 1)) {
        last = v;
        count++;
      }
      expect([count, last]).toEqual([n, 0]);
    });

    it('is lazy: nothing is visited until iterated, and probe counts one visit per yielded vertex', () => {
      const g = fixture();
      const counts: Partial<Record<ProbeEvent, number>> = {};
      attachProbe(g, {
        count: (event, n = 1) => {
          counts[event] = (counts[event] ?? 0) + n;
        },
      });
      const traversal = g.dfs('A');
      expect(counts.visit).toBeUndefined();
      expect([...traversal]).toHaveLength(5);
      expect(counts.visit).toBe(5);
      expect([...g.bfs('A')]).toHaveLength(5);
      expect(counts.visit).toBe(10);
    });

    it('counts no visit for plain iteration: vertices, edges, neighbors and the default iterator', () => {
      const g = fixture();
      const counts: Partial<Record<ProbeEvent, number>> = {};
      attachProbe(g, {
        count: (event, n = 1) => {
          counts[event] = (counts[event] ?? 0) + n;
        },
      });
      expect([...g]).toHaveLength(5);
      expect([...g.vertices()]).toHaveLength(5);
      expect([...g.edges()]).toHaveLength(5);
      expect([...g.neighbors('D')]).toHaveLength(3);
      expect(g.toArray()).toHaveLength(5);
      expect(counts).toEqual({});
    });

    it('throws ConcurrentModificationError when mutated mid-traversal', () => {
      const g = fixture();
      const traversal = g.bfs('A');
      traversal.next();
      g.addVertex('Z');
      expect(() => traversal.next()).toThrow(ConcurrentModificationError);
    });

    // The traversal reads the adjacency of the vertex it just yielded: resuming it after that
    // vertex was removed would crash with a TypeError instead of failing fast.
    it.each(['dfs', 'bfs'] as const)(
      'throws ConcurrentModificationError, not TypeError, when %s yields a vertex that is then removed',
      (method) => {
        const g = fixture();
        expect(() => {
          for (const v of g[method]('A')) g.removeVertex(v);
        }).toThrow(ConcurrentModificationError);
        expect(g.vertexCount).toBe(4);
      },
    );

    it.each(['dfs', 'bfs'] as const)(
      'throws ConcurrentModificationError when the graph is cleared mid-%s',
      (method) => {
        const g = fixture();
        const traversal = g[method]('A');
        expect(traversal.next().value).toBe('A');
        g.clear();
        expect(() => traversal.next()).toThrow(ConcurrentModificationError);
      },
    );
  });

  describe('vertices', () => {
    it('addVertex notifies only when the vertex is new', () => {
      const g = new Graph<string>();
      const listener = vi.fn();
      g.subscribe(listener);
      expect(g.addVertex('a')).toBe(true);
      expect(g.addVertex('a')).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(g.hasVertex('a')).toBe(true);
      expect(g.vertexCount).toBe(1);
    });

    it('treats two structurally equal objects as two vertices', () => {
      const g = new Graph<{ id: number }>();
      const a = { id: 1 };
      const b = { id: 1 };
      g.addVertex(a);
      g.addVertex(b);
      expect(g.vertexCount).toBe(2);
      expect(g.hasVertex({ id: 1 })).toBe(false);
    });

    it('removeVertex removes incident edges of an undirected graph and notifies once', () => {
      const g = fixture();
      const listener = vi.fn();
      g.subscribe(listener);
      expect(g.removeVertex('D')).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(g.edgeCount).toBe(2);
      expect(g.hasEdge('B', 'D')).toBe(false);
      expect([...g.neighbors('B')]).toEqual(['A']);
      expect([...g.neighbors('E')]).toEqual([]);
    });

    it('removeVertex removes incoming and outgoing edges of a directed graph', () => {
      const g = fixture(true);
      g.addEdge('D', 'D');
      g.addEdge('E', 'D');
      expect(g.edgeCount).toBe(7);
      g.removeVertex('D');
      expect(g.edgeCount).toBe(2);
      expect(g.hasEdge('B', 'D')).toBe(false);
      expect(g.hasEdge('E', 'D')).toBe(false);
      expect([...g.neighbors('B')]).toEqual([]);
    });

    it('removeVertex of a self-loop vertex counts the loop once', () => {
      for (const directed of [false, true]) {
        const g = new Graph<string>({ directed });
        g.addEdge('a', 'a');
        g.addEdge('a', 'b');
        g.removeVertex('a');
        expect(g.edgeCount).toBe(0);
        expect(g.vertexCount).toBe(1);
      }
    });

    it('removeVertex of an unknown vertex is a silent no-op', () => {
      const g = fixture();
      const listener = vi.fn();
      g.subscribe(listener);
      expect(g.removeVertex('nope')).toBe(false);
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('edges', () => {
    it('addEdge creates both vertices and notifies exactly once', () => {
      const g = new Graph<string>();
      const listener = vi.fn();
      g.subscribe(listener);
      g.addEdge('X', 'Y');
      expect(listener).toHaveBeenCalledTimes(1);
      expect(g.vertexCount).toBe(2);
      expect(g.edgeCount).toBe(1);
      expect(g.hasEdge('X', 'Y')).toBe(true);
      expect(g.hasEdge('Y', 'X')).toBe(true);
    });

    it('addEdge notifies once when only one endpoint is new', () => {
      const g = new Graph<string>();
      g.addVertex('X');
      const listener = vi.fn();
      g.subscribe(listener);
      g.addEdge('X', 'Y');
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('directed edges are one-way', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('a', 'b');
      expect(g.directed).toBe(true);
      expect(g.hasEdge('a', 'b')).toBe(true);
      expect(g.hasEdge('b', 'a')).toBe(false);
    });

    it('replacing edge data keeps edgeCount and notifies once, only when the data changes', () => {
      const g = new Graph<string, number>();
      g.addEdge('a', 'b', 1);
      const listener = vi.fn();
      g.subscribe(listener);
      g.addEdge('a', 'b', 2);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(g.edgeCount).toBe(1);
      expect(g.getEdge('a', 'b')).toBe(2);
      expect(g.getEdge('b', 'a')).toBe(2);
      g.addEdge('b', 'a', 2);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('a self-loop is counted once in both modes and yielded once by edges()', () => {
      for (const directed of [false, true]) {
        const g = new Graph<string>({ directed });
        g.addEdge('a', 'a');
        expect(g.edgeCount).toBe(1);
        expect([...g.edges()]).toEqual([['a', 'a', undefined]]);
        expect([...g.neighbors('a')]).toEqual(['a']);
      }
    });

    it('removeEdge removes both directions of an undirected edge and only one of a directed edge', () => {
      const u = fixture();
      const listener = vi.fn();
      u.subscribe(listener);
      expect(u.removeEdge('B', 'A')).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(u.hasEdge('A', 'B')).toBe(false);
      expect(u.edgeCount).toBe(4);
      expect(u.removeEdge('A', 'B')).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);

      const d = new Graph<string>({ directed: true });
      d.addEdge('a', 'b');
      d.addEdge('b', 'a');
      expect(d.removeEdge('a', 'b')).toBe(true);
      expect(d.hasEdge('b', 'a')).toBe(true);
      expect(d.edgeCount).toBe(1);
      d.removeVertex('b');
      expect(d.edgeCount).toBe(0);
    });

    it('getEdge returns undefined for a missing edge or unknown vertices', () => {
      const g = new Graph<string, number>();
      g.addEdge('a', 'b', 5);
      expect(g.getEdge('a', 'z')).toBeUndefined();
      expect(g.getEdge('q', 'a')).toBeUndefined();
      expect(g.hasEdge('q', 'a')).toBe(false);
    });

    it('edges() yields each undirected edge once, oriented by vertex insertion order', () => {
      const g = new Graph<string, number>();
      g.addEdge('b', 'a', 1);
      g.addEdge('c', 'a', 2);
      g.addEdge('b', 'c', 3);
      expect([...g.edges()]).toEqual([
        ['b', 'a', 1],
        ['b', 'c', 3],
        ['a', 'c', 2],
      ]);
    });

    it('edges() yields every directed edge', () => {
      const g = fixture(true);
      expect([...g.edges()].map(([a, b]) => a + b)).toEqual([
        'AB',
        'AC',
        'BD',
        'CD',
        'DE',
      ]);
    });
  });

  describe('queries and collection behavior', () => {
    it('neighbors yields in insertion order and throws eagerly for an unknown vertex', () => {
      const g = fixture();
      expect([...g.neighbors('D')]).toEqual(['B', 'C', 'E']);
      expect(() => g.neighbors('missing')).toThrow(GraphError);
    });

    it('iterates vertices in insertion order, with size, isEmpty and toArray', () => {
      const g = fixture();
      expect([...g]).toEqual(['A', 'B', 'C', 'D', 'E']);
      expect([...g.vertices()]).toEqual(['A', 'B', 'C', 'D', 'E']);
      expect(g.toArray()).toEqual(['A', 'B', 'C', 'D', 'E']);
      expect(g.size).toBe(5);
      expect(g.isEmpty()).toBe(false);
      expect(new Graph<string>().isEmpty()).toBe(true);
    });

    it('clear empties the graph and notifies only when it was not empty', () => {
      const g = fixture(true);
      const listener = vi.fn();
      g.subscribe(listener);
      g.clear();
      g.clear();
      expect(listener).toHaveBeenCalledTimes(1);
      expect([g.vertexCount, g.edgeCount]).toEqual([0, 0]);
      g.addEdge('a', 'b');
      g.removeVertex('b');
      expect(g.edgeCount).toBe(0);
    });

    it('vertex, edge and neighbor iterators fail fast after a mutation', () => {
      const g = fixture();
      const gens = [g.vertices(), g.edges(), g.neighbors('A')];
      g.addVertex('Z');
      for (const gen of gens) {
        expect(() => gen.next()).toThrow(ConcurrentModificationError);
      }
    });
  });

  describe('internal accessor', () => {
    it('adjacencyOf exposes the out-adjacency for sibling modules', () => {
      const g = new Graph<string, number>({ directed: true });
      g.addEdge('a', 'b', 4);
      const adj = adjacencyOf(g);
      expect([...adj.keys()]).toEqual(['a', 'b']);
      expect(adj.get('a')?.get('b')).toBe(4);
      expect(adj.get('b')?.size).toBe(0);
    });
  });

  describe('types', () => {
    it('requires edge data exactly when E is not undefined', () => {
      const unweighted = new Graph<string>();
      unweighted.addEdge('a', 'b');
      // @ts-expect-error unweighted graphs take no edge data
      unweighted.addEdge('a', 'b', 1);

      const weighted = new Graph<string, number>();
      // @ts-expect-error a weight is required
      weighted.addEdge('a', 'b');
      weighted.addEdge('a', 'b', 3);

      const optional = new Graph<string, number | undefined>();
      optional.addEdge('a', 'b', undefined);

      expectTypeOf(unweighted.addEdge).parameters.toEqualTypeOf<
        [string, string]
      >();
      expectTypeOf(weighted.addEdge).parameters.toEqualTypeOf<
        [string, string, number]
      >();
      expectTypeOf(weighted.getEdge('a', 'b')).toEqualTypeOf<
        number | undefined
      >();
      expectTypeOf(weighted.edges()).toEqualTypeOf<
        Generator<[string, string, number]>
      >();
    });
  });
});
