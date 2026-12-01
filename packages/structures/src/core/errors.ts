/**
 * Thrown by the next `next()` of a live generator when its structure was modified after the generator was created.
 */
export class ConcurrentModificationError extends Error {
  /** Always `'ConcurrentModificationError'`. */
  override readonly name = 'ConcurrentModificationError';

  /**
   * Creates the error.
   *
   * @param message - Error message; defaults to a generic explanation.
   */
  constructor(message = 'The structure was modified during iteration') {
    super(message);
  }
}

/** Thrown for graph misuse: unknown vertex, cycle in a topological sort, negative weight. */
export class GraphError extends Error {
  /** Always `'GraphError'`. */
  override readonly name = 'GraphError';
}
