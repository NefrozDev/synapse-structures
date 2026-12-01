import { describe, expect, it, vi } from 'vitest';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe } from '../core/probe';
import { Trie } from './trie';

describe('Trie', () => {
  describe('insert / has / hasPrefix', () => {
    it('distinguishes a stored word from a mere prefix', () => {
      const trie = new Trie();
      expect(trie.insert('car')).toBe(true);
      expect(trie.has('car')).toBe(true);
      expect(trie.has('ca')).toBe(false);
      expect(trie.hasPrefix('ca')).toBe(true);
      expect(trie.hasPrefix('cars')).toBe(false);
      expect(trie.size).toBe(1);
    });
    it('rejects duplicates without notifying', () => {
      const trie = Trie.from(['car']);
      const listener = vi.fn();
      trie.subscribe(listener);
      expect(trie.insert('car')).toBe(false);
      expect(trie.size).toBe(1);
      expect(listener).not.toHaveBeenCalled();
    });
    it('notifies once per real insert', () => {
      const trie = new Trie();
      const listener = vi.fn();
      trie.subscribe(listener);
      trie.insert('car');
      trie.insert('cart');
      expect(listener).toHaveBeenCalledTimes(2);
    });
    it('supports the empty-string word', () => {
      const trie = new Trie();
      expect(trie.has('')).toBe(false);
      expect(trie.hasPrefix('')).toBe(true);
      expect(trie.insert('')).toBe(true);
      expect(trie.has('')).toBe(true);
      expect(trie.size).toBe(1);
      expect(trie.delete('')).toBe(true);
      expect(trie.isEmpty()).toBe(true);
    });
    it('works on code points: accents and astral characters', () => {
      const trie = Trie.from(['été', '😀a', '😀b']);
      expect(trie.has('été')).toBe(true);
      expect(trie.has('ete')).toBe(false);
      expect(trie.hasPrefix('ét')).toBe(true);
      expect(trie.hasPrefix('😀')).toBe(true);
      expect([...trie.withPrefix('😀')]).toEqual(['😀a', '😀b']);
    });
  });

  describe('delete', () => {
    it('keeps longer words sharing the prefix', () => {
      const trie = Trie.from(['car', 'cart']);
      expect(trie.delete('car')).toBe(true);
      expect(trie.has('car')).toBe(false);
      expect(trie.has('cart')).toBe(true);
      expect(trie.size).toBe(1);
    });
    it('keeps shorter words and prunes the dead branch', () => {
      const trie = Trie.from(['car', 'cart']);
      trie.delete('cart');
      expect(trie.has('car')).toBe(true);
      expect(trie.hasPrefix('cart')).toBe(false);
      expect(trie.hasPrefix('car')).toBe(true);
    });
    it('prunes the whole branch of the last word', () => {
      const trie = Trie.from(['car']);
      trie.delete('car');
      expect(trie.hasPrefix('c')).toBe(false);
      expect([...trie]).toEqual([]);
    });
    it('returns false without notifying for absent words and bare prefixes', () => {
      const trie = Trie.from(['cart']);
      const listener = vi.fn();
      trie.subscribe(listener);
      expect(trie.delete('car')).toBe(false);
      expect(trie.delete('dog')).toBe(false);
      expect(trie.size).toBe(1);
      expect(listener).not.toHaveBeenCalled();
    });
    it('notifies once on a real delete', () => {
      const trie = Trie.from(['car']);
      const listener = vi.fn();
      trie.subscribe(listener);
      trie.delete('car');
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('iteration and withPrefix', () => {
    it('yields words in code point order, prefixes first', () => {
      const trie = Trie.from(['cart', 'b', 'car', 'ça', 'cab', '😀', '～']);
      // U+FF5E (BMP) < U+1F600 (astral) in code point order, though not in UTF-16 order.
      expect([...trie]).toEqual(['b', 'cab', 'car', 'cart', 'ça', '～', '😀']);
      expect(trie.toArray()).toEqual([...trie]);
    });
    it('withPrefix("") yields everything', () => {
      const trie = Trie.from(['b', 'a', '']);
      expect([...trie.withPrefix('')]).toEqual(['', 'a', 'b']);
    });
    it('withPrefix yields the prefix itself when it is a word', () => {
      const trie = Trie.from(['car', 'cart', 'dog']);
      expect([...trie.withPrefix('car')]).toEqual(['car', 'cart']);
      expect([...trie.withPrefix('x')]).toEqual([]);
    });
    it('is lazy: stops expanding when the consumer stops', () => {
      const trie = Trie.from(['a', 'b', 'c']);
      const counts: string[] = [];
      attachProbe(trie, { count: (e) => counts.push(e) });
      for (const w of trie) {
        if (w === 'a') break;
      }
      expect(counts.filter((e) => e === 'visit')).toHaveLength(2);
    });
    it('handles very long words without recursion', () => {
      const word = 'a'.repeat(50_000);
      const trie = Trie.from([word]);
      expect([...trie]).toEqual([word]);
      expect(trie.delete(word)).toBe(true);
    });
    it('throws ConcurrentModificationError after a mutation', () => {
      const trie = Trie.from(['a', 'b']);
      const gen = trie[Symbol.iterator]();
      gen.next();
      trie.insert('c');
      expect(() => gen.next()).toThrow(ConcurrentModificationError);
    });
    it('withPrefix captures modCount when called', () => {
      const trie = Trie.from(['a']);
      const gen = trie.withPrefix('a');
      trie.insert('ab');
      expect(() => gen.next()).toThrow(ConcurrentModificationError);
    });
  });

  describe('collection basics', () => {
    it('clear empties the trie and notifies only when non-empty', () => {
      const trie = Trie.from(['a']);
      const listener = vi.fn();
      trie.subscribe(listener);
      trie.clear();
      trie.clear();
      expect(trie.size).toBe(0);
      expect(trie.isEmpty()).toBe(true);
      expect(trie.hasPrefix('a')).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('probe', () => {
    function probed(trie: Trie): Record<string, number> {
      const counts: Record<string, number> = {};
      attachProbe(trie, {
        count: (e, n = 1) => {
          counts[e] = (counts[e] ?? 0) + n;
        },
      });
      return counts;
    }
    it('counts one visit per character walked', () => {
      const trie = new Trie();
      const counts = probed(trie);
      trie.insert('car');
      expect(counts['visit']).toBe(3);
      trie.has('ca');
      expect(counts['visit']).toBe(5);
      expect(counts['compare']).toBeUndefined();
    });
    it('counts visits for hasPrefix and delete walks', () => {
      const trie = Trie.from(['car']);
      const counts = probed(trie);
      trie.hasPrefix('ca');
      expect(counts['visit']).toBe(2);
      trie.delete('car');
      expect(counts['visit']).toBe(5);
    });
    it('counts one visit per expanded node on iteration', () => {
      const trie = Trie.from(['ab', 'ac']);
      const counts = probed(trie);
      expect([...trie]).toEqual(['ab', 'ac']);
      expect(counts['visit']).toBe(4); // root, a, b, c
    });
    it('counts the descent of withPrefix like a search, then each expanded node', () => {
      const trie = Trie.from(['car', 'card', 'cart', 'dog']);
      const counts = probed(trie);
      expect([...trie.withPrefix('car')]).toEqual(['car', 'card', 'cart']);
      expect(counts['visit']).toBe(6); // root, c, a on the way down; then r, d, t
      counts['visit'] = 0;
      expect([...trie.withPrefix('cx')]).toEqual([]);
      expect(counts['visit']).toBe(2); // root, then c, which has no x
    });
  });
});
