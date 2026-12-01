export interface Collection<T> extends Iterable<T> {
  readonly size: number;
  isEmpty(): boolean;
  clear(): void;
  toArray(): T[];
}
