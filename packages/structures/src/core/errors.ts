export class ConcurrentModificationError extends Error {
  override readonly name = 'ConcurrentModificationError';

  constructor(message = 'The structure was modified during iteration') {
    super(message);
  }
}

/** Thrown for graph misuse: unknown vertex, cycle in a topological sort, negative weight. */
export class GraphError extends Error {
  override readonly name = 'GraphError';
}
