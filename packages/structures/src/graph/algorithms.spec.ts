import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { GraphError } from '../core/errors';
import { attachProbe, type ProbeEvent } from '../core/probe';
import { Graph } from './graph';
import type { DijkstraResult } from './algorithms';

function weighted(directed = false): Graph<string, number> {
  const g = new Graph<string, number>({ directed });
  g.addEdge('A', 'B', 4);
  g.addEdge('A', 'C', 1);
  g.addEdge('C', 'B', 2);
  g.addEdge('B', 'D', 1);
  return g;
}

function recorder(): {
  counts: Partial<Record<ProbeEvent, number>>;
  probe: { count(e: ProbeEvent, n?: number): void };
} {
  const counts: Partial<Record<ProbeEvent, number>> = {};
  return {
    counts,
    probe: {
      count: (event, n = 1) => {
        counts[event] = (counts[event] ?? 0) + n;
      },
    },
  };
}

describe('graph algorithms', () => {
  describe('hasCycle', () => {
    it('is false for an empty graph and an undirected tree', () => {
      expect(new Graph<string>().hasCycle()).toBe(false);
      const g = new Graph<string>();
      g.addEdge('A', 'B');
      g.addEdge('A', 'C');
      g.addEdge('C', 'D');
      expect(g.hasCycle()).toBe(false);
    });

    it('is true for an undirected triangle', () => {
      const g = new Graph<string>();
      g.addEdge('A', 'B');
      g.addEdge('B', 'C');
      g.addEdge('C', 'A');
      expect(g.hasCycle()).toBe(true);
    });

    it('finds an undirected cycle in a later component', () => {
      const g = new Graph<string>();
      g.addEdge('X', 'Y');
      g.addEdge('A', 'B');
      g.addEdge('B', 'C');
      g.addEdge('C', 'A');
      expect(g.hasCycle()).toBe(true);
    });

    it('is false for a directed DAG with a diamond shortcut', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('A', 'B');
      g.addEdge('B', 'C');
      g.addEdge('A', 'C');
      expect(g.hasCycle()).toBe(false);
    });

    it('is true for a directed 2-cycle and a longer cycle', () => {
      const two = new Graph<string>({ directed: true });
      two.addEdge('A', 'B');
      two.addEdge('B', 'A');
      expect(two.hasCycle()).toBe(true);
      const three = new Graph<string>({ directed: true });
      three.addEdge('A', 'B');
      three.addEdge('B', 'C');
      three.addEdge('C', 'A');
      expect(three.hasCycle()).toBe(true);
    });

    it('counts a self-loop as a cycle in both kinds of graph', () => {
      for (const directed of [false, true]) {
        const g = new Graph<string>({ directed });
        g.addEdge('A', 'A');
        expect(g.hasCycle()).toBe(true);
      }
    });

    it('handles a 100 000-vertex path without recursion', () => {
      for (const directed of [false, true]) {
        const g = new Graph<number>({ directed });
        for (let i = 0; i < 100_000; i++) g.addEdge(i, i + 1);
        expect(g.hasCycle()).toBe(false);
      }
    });
  });

  describe('topologicalSort', () => {
    it('respects every edge', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('shirt', 'tie');
      g.addEdge('tie', 'jacket');
      g.addEdge('trousers', 'shoes');
      g.addEdge('trousers', 'belt');
      g.addEdge('belt', 'jacket');
      const order = g.topologicalSort();
      expect(order).toHaveLength(g.vertexCount);
      for (const [from, to] of g.edges()) {
        expect(order.indexOf(from)).toBeLessThan(order.indexOf(to));
      }
    });

    it('breaks ties by vertex insertion order', () => {
      const g = new Graph<string>({ directed: true });
      g.addVertex('c');
      g.addVertex('a');
      g.addVertex('b');
      g.addEdge('b', 'a');
      expect(g.topologicalSort()).toEqual(['c', 'b', 'a']);
    });

    it('returns [] for an empty graph', () => {
      expect(new Graph<string>({ directed: true }).topologicalSort()).toEqual(
        [],
      );
    });

    it('throws GraphError on a cycle, including a self-loop', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('A', 'B');
      g.addEdge('B', 'A');
      expect(() => g.topologicalSort()).toThrow(GraphError);
      expect(() => g.topologicalSort()).toThrow(/cycle/i);
      const loop = new Graph<string>({ directed: true });
      loop.addEdge('A', 'A');
      expect(() => loop.topologicalSort()).toThrow(GraphError);
    });

    it('throws GraphError on an undirected graph', () => {
      const g = new Graph<string>();
      g.addEdge('A', 'B');
      expect(() => g.topologicalSort()).toThrow(GraphError);
      expect(() => g.topologicalSort()).toThrow(/undirected/i);
    });
  });

  describe('connectedComponents', () => {
    it('returns [] for an empty graph', () => {
      expect(new Graph<string>().connectedComponents()).toEqual([]);
    });

    it('splits components, ordered by first vertex, BFS order inside', () => {
      const g = new Graph<string>();
      g.addEdge('A', 'B');
      g.addEdge('C', 'D');
      g.addEdge('A', 'E');
      g.addVertex('Z');
      expect(g.connectedComponents()).toEqual([
        ['A', 'B', 'E'],
        ['C', 'D'],
        ['Z'],
      ]);
    });

    it('treats directed edges as undirected (weakly connected)', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('A', 'B');
      g.addEdge('C', 'B');
      g.addEdge('X', 'Y');
      expect(g.connectedComponents()).toEqual([
        ['A', 'B', 'C'],
        ['X', 'Y'],
      ]);
    });
  });

  describe('shortestPath', () => {
    it('returns the fewest-edges path', () => {
      const g = new Graph<string>();
      g.addEdge('A', 'B');
      g.addEdge('B', 'C');
      g.addEdge('C', 'D');
      g.addEdge('A', 'D');
      expect(g.shortestPath('A', 'C')).toEqual(['A', 'B', 'C']);
      expect(g.shortestPath('A', 'D')).toEqual(['A', 'D']);
    });

    it('returns [from] when from === to', () => {
      const g = new Graph<string>();
      g.addVertex('A');
      expect(g.shortestPath('A', 'A')).toEqual(['A']);
    });

    it('returns undefined when unreachable (including against edge direction)', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('A', 'B');
      g.addVertex('Z');
      expect(g.shortestPath('A', 'Z')).toBeUndefined();
      expect(g.shortestPath('B', 'A')).toBeUndefined();
    });

    it('throws GraphError for an unknown endpoint', () => {
      const g = new Graph<string>();
      g.addVertex('A');
      expect(() => g.shortestPath('A', 'nope')).toThrow(GraphError);
      expect(() => g.shortestPath('nope', 'A')).toThrow(GraphError);
    });
  });

  describe('dijkstra', () => {
    it('computes distances and the path on the fixture', () => {
      const result = weighted().dijkstra('A');
      expect(result.distances.get('A')).toBe(0);
      expect(result.distances.get('C')).toBe(1);
      expect(result.distances.get('B')).toBe(3);
      expect(result.distances.get('D')).toBe(4);
      expect(result.pathTo('D')).toEqual(['A', 'C', 'B', 'D']);
      expect(result.pathTo('A')).toEqual(['A']);
      expect(result.previous.get('D')).toBe('B');
      expect(result.previous.has('A')).toBe(false);
    });

    it('omits unreachable vertices and pathTo returns undefined for them', () => {
      const g = weighted(true);
      g.addVertex('Z');
      const result = g.dijkstra('D');
      expect(result.distances.has('Z')).toBe(false);
      expect(result.distances.has('A')).toBe(false);
      expect(result.pathTo('Z')).toBeUndefined();
      expect(result.pathTo('A')).toBeUndefined();
    });

    it('accepts a weight function for object edges', () => {
      const g = new Graph<string, { w: number }>();
      g.addEdge('a', 'b', { w: 2 });
      g.addEdge('b', 'c', { w: 3 });
      const result = g.dijkstra('a', (e) => e.w);
      expect(result.distances.get('c')).toBe(5);
    });

    it('lets an explicit weight function override numeric edge values', () => {
      const result = weighted().dijkstra('A', () => 1);
      expect(result.distances.get('D')).toBe(2);
    });

    it('handles zero-weight edges and stale queue entries', () => {
      const g = new Graph<string, number>({ directed: true });
      g.addEdge('A', 'B', 10);
      g.addEdge('A', 'C', 1);
      g.addEdge('C', 'B', 0);
      expect(g.dijkstra('A').distances.get('B')).toBe(1);
    });

    it('throws GraphError for an unknown source', () => {
      expect(() => weighted().dijkstra('nope')).toThrow(GraphError);
    });

    it('throws GraphError on negative and non-finite weights', () => {
      const neg = new Graph<string, number>({ directed: true });
      neg.addEdge('A', 'B', -1);
      expect(() => neg.dijkstra('A')).toThrow(GraphError);
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
        const g = new Graph<string, number>({ directed: true });
        g.addEdge('A', 'B', bad);
        expect(() => g.dijkstra('A')).toThrow(GraphError);
      }
    });

    it('throws on a negative edge into an already-settled vertex', () => {
      const g = new Graph<string, number>({ directed: true });
      g.addEdge('A', 'B', 1);
      g.addEdge('B', 'A', -1);
      expect(() => g.dijkstra('A')).toThrow(GraphError);
    });

    it('pathTo is unaffected by mutating the returned maps', () => {
      const result = weighted().dijkstra('A');
      (result.previous as Map<string, string>).delete('B');
      (result.distances as Map<string, number>).clear();
      expect(result.pathTo('D')).toEqual(['A', 'C', 'B', 'D']);
    });

    it('type: weight is optional only when E is a number', () => {
      const numeric = new Graph<string, number>();
      numeric.addVertex('a');
      expectTypeOf(numeric.dijkstra('a')).toEqualTypeOf<
        DijkstraResult<string>
      >();
      const objects = new Graph<string, { w: number }>();
      objects.addEdge('a', 'b', { w: 1 });
      // @ts-expect-error weight is required when E is not a number
      const missingWeight = (): unknown => objects.dijkstra('a');
      expect(missingWeight).toBeTypeOf('function');
      expectTypeOf(objects.dijkstra('a', (e) => e.w)).toEqualTypeOf<
        DijkstraResult<string>
      >();
    });
  });

  describe('purity and probe', () => {
    it('never notifies listeners nor changes the graph', () => {
      const g = weighted();
      const listener = vi.fn();
      g.subscribe(listener);
      const before = [...g.edges()];
      g.hasCycle();
      g.connectedComponents();
      g.shortestPath('A', 'D');
      g.dijkstra('A');
      const d = new Graph<string>({ directed: true });
      d.addEdge('a', 'b');
      d.subscribe(listener);
      d.topologicalSort();
      expect(listener).not.toHaveBeenCalled();
      expect([...g.edges()]).toEqual(before);
      expect(g.vertexCount).toBe(4);
    });

    it('dijkstra counts one visit per settled vertex and forwards compare from the queue', () => {
      const g = weighted();
      const { counts, probe } = recorder();
      attachProbe(g, probe);
      g.dijkstra('A');
      expect(counts.visit).toBe(4);
      expect(counts.compare).toBeGreaterThan(0);
    });

    it('counts visits for the other algorithms', () => {
      const g = weighted();
      const { counts, probe } = recorder();
      attachProbe(g, probe);
      g.connectedComponents();
      expect(counts.visit).toBe(4);
      g.shortestPath('A', 'D');
      // A and B are dequeued; D is found while expanding B.
      expect(counts.visit).toBe(6);
    });

    it('hasCycle counts one visit per vertex entered', () => {
      const g = new Graph<string>();
      g.addEdge('A', 'B');
      g.addEdge('B', 'C');
      const { counts, probe } = recorder();
      attachProbe(g, probe);
      expect(g.hasCycle()).toBe(false);
      expect(counts.visit).toBe(3);
    });

    it('topologicalSort counts one visit per vertex', () => {
      const g = new Graph<string>({ directed: true });
      g.addEdge('A', 'B');
      g.addEdge('B', 'C');
      const { counts, probe } = recorder();
      attachProbe(g, probe);
      g.topologicalSort();
      expect(counts.visit).toBe(3);
    });
  });
});
