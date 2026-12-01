import { describe, test } from 'vitest';
import { Graph } from '../src';
import { createRng } from '../src/metrics';
import { N } from './data';

// Sparse random graph: a spanning path (so it is connected) plus 2 random edges per vertex.
const rng = createRng(42);
const weight = (): number => 1 + Math.floor(rng() * 10);
const graph = new Graph<number, number>();
for (let v = 1; v < N; v++) graph.addEdge(v - 1, v, weight());
for (let i = 0; i < N * 2; i++) {
  graph.addEdge(Math.floor(rng() * N), Math.floor(rng() * N), weight());
}

describe(`Graph (${N} vertices, ${graph.edgeCount} edges)`, () => {
  test('traversals and shortest paths', async ({ bench }) => {
    await bench.compare(
      bench('bfs', () => {
        let last = -1;
        for (const vertex of graph.bfs(0)) last = vertex;
        return last;
      }),
      bench('dfs', () => {
        let last = -1;
        for (const vertex of graph.dfs(0)) last = vertex;
        return last;
      }),
      bench('dijkstra', () => {
        graph.dijkstra(0);
      }),
    );
  });
});
