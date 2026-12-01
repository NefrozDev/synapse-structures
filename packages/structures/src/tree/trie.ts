import type { Collection } from '../core/collection';
import { Observable } from '../core/observable';

interface TrieNode {
  readonly children: Map<string, TrieNode>;
  isWord: boolean;
}

function createNode(): TrieNode {
  return { children: new Map(), isWord: false };
}

/**
 * Prefix tree over Unicode code points (not UTF-16 code units), so 'été' and emoji are
 * single steps. Words come out in code point order, a word before its extensions.
 * Child keys are sorted at expansion time; every operation is iterative.
 */
export class Trie extends Observable implements Collection<string> {
  private root = createNode();
  private count = 0;

  /** Builds a trie by inserting every word. No notification. */
  static from(words: Iterable<string>): Trie {
    const trie = new Trie();
    for (const word of words) trie.insert(word);
    return trie;
  }

  /** Number of stored words. */
  get size(): number {
    return this.count;
  }

  /** Whether no word is stored. */
  isEmpty(): boolean {
    return this.count === 0;
  }

  /** Returns `false` (and does not notify) when the word is already stored. */
  insert(word: string): boolean {
    let node = this.root;
    for (const ch of word) {
      this.probe?.count('visit');
      let next = node.children.get(ch);
      if (!next) {
        next = createNode();
        node.children.set(ch, next);
      }
      node = next;
    }
    if (node.isWord) return false;
    node.isWord = true;
    this.count++;
    this.notify();
    return true;
  }

  /** Whether exactly `word` is stored. O(L), L being its length in code points. */
  has(word: string): boolean {
    return this.walk(word)?.isWord === true;
  }

  /**
   * Whether some stored word starts with `prefix`. O(L). The empty prefix always matches, even on an empty trie.
   */
  hasPrefix(prefix: string): boolean {
    return this.walk(prefix) !== undefined;
  }

  /** Removes `word` and prunes branches left empty; `false` (no notification) when absent. */
  delete(word: string): boolean {
    const path: { parent: TrieNode; key: string }[] = [];
    let node = this.root;
    for (const key of word) {
      this.probe?.count('visit');
      const next = node.children.get(key);
      if (!next) return false;
      path.push({ parent: node, key });
      node = next;
    }
    if (!node.isWord) return false;
    node.isWord = false;
    for (let i = path.length - 1; i >= 0; i--) {
      const step = path[i];
      const child = step?.parent.children.get(step.key);
      if (!step || !child || child.isWord || child.children.size > 0) break;
      step.parent.children.delete(step.key);
    }
    this.count--;
    this.notify();
    return true;
  }

  /** Removes every word. O(1). */
  clear(): void {
    if (this.count === 0) return;
    this.root = createNode();
    this.count = 0;
    this.notify();
  }

  /** Lazily yields every stored word starting with `prefix`, in code point order. */
  withPrefix(prefix: string): Generator<string> {
    return this.guard(this.words(prefix));
  }

  /**
   * Lazily yields every stored word in code point order. Throws {@link ConcurrentModificationError} if the trie changes meanwhile.
   */
  [Symbol.iterator](): Generator<string> {
    return this.guard(this.words(''));
  }

  /** Every stored word, in code point order. */
  toArray(): string[] {
    return [...this];
  }

  /** Walks `text` from the root, counting one visit per character; undefined if the path ends. */
  private walk(text: string): TrieNode | undefined {
    let node = this.root;
    for (const ch of text) {
      this.probe?.count('visit');
      const next = node.children.get(ch);
      if (!next) return undefined;
      node = next;
    }
    return node;
  }

  private *words(prefix: string): Generator<string> {
    // Descent to the prefix node is not counted: only expanded nodes are visits here.
    let start = this.root;
    for (const ch of prefix) {
      const next = start.children.get(ch);
      if (!next) return;
      start = next;
    }
    const stack: { node: TrieNode; word: string }[] = [
      { node: start, word: prefix },
    ];
    for (let top = stack.pop(); top; top = stack.pop()) {
      this.probe?.count('visit');
      const { node, word } = top;
      // Reverse code point order onto the stack so the smallest key pops first.
      const entries = [...node.children].sort(
        ([a], [b]) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0),
      );
      for (let i = entries.length - 1; i >= 0; i--) {
        const [key, child] = entries[i] as [string, TrieNode];
        stack.push({ node: child, word: word + key });
      }
      if (node.isWord) yield word;
    }
  }
}
