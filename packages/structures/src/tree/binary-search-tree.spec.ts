import fc from 'fast-check';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { Comparator } from '../core/compare';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe } from '../core/probe';
import { BinarySearchTree } from './binary-search-tree';

const FIXED = [8, 3, 10, 1, 6, 14, 4, 7, 13];

function build(values: number[]): BinarySearchTree<number> {
  return BinarySearchTree.from(values);
}

describe('BinarySearchTree', () => {
  describe('traversals on the fixed tree', () => {
    const tree = build(FIXED);

    it('preOrder visits root, left, right', () => {
      expect([...tree.preOrder()]).toEqual([8, 3, 1, 6, 4, 7, 10, 14, 13]);
    });
    it('inOrder yields sorted values and is the default iteration', () => {
      expect([...tree.inOrder()]).toEqual([1, 3, 4, 6, 7, 8, 10, 13, 14]);
      expect([...tree]).toEqual([1, 3, 4, 6, 7, 8, 10, 13, 14]);
      expect(tree.toArray()).toEqual([1, 3, 4, 6, 7, 8, 10, 13, 14]);
    });
    it('postOrder visits left, right, root', () => {
      expect([...tree.postOrder()]).toEqual([1, 4, 7, 6, 3, 13, 14, 10, 8]);
    });
    it('levelOrder visits level by level', () => {
      expect([...tree.levelOrder()]).toEqual([8, 3, 10, 1, 6, 14, 4, 7, 13]);
    });
    it('traversals of an empty tree yield nothing', () => {
      const empty = new BinarySearchTree<number>();
      expect([...empty.preOrder()]).toEqual([]);
      expect([...empty.inOrder()]).toEqual([]);
      expect([...empty.postOrder()]).toEqual([]);
      expect([...empty.levelOrder()]).toEqual([]);
    });
  });

  describe('add', () => {
    it('returns true and notifies once on a new element', () => {
      const tree = new BinarySearchTree<number>();
      const listener = vi.fn();
      tree.subscribe(listener);
      expect(tree.add(5)).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(tree.size).toBe(1);
    });
    it('returns false, does not notify and keeps size on a duplicate', () => {
      const tree = build([5, 3]);
      const listener = vi.fn();
      tree.subscribe(listener);
      expect(tree.add(3)).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      expect(tree.size).toBe(2);
    });
  });

  describe('delete', () => {
    it('removes a leaf', () => {
      const tree = build(FIXED);
      expect(tree.delete(13)).toBe(true);
      expect([...tree.inOrder()]).toEqual([1, 3, 4, 6, 7, 8, 10, 14]);
      expect(tree.size).toBe(8);
    });
    it('removes a node with one child', () => {
      const tree = build(FIXED);
      expect(tree.delete(14)).toBe(true);
      expect([...tree.levelOrder()]).toEqual([8, 3, 10, 1, 6, 13, 4, 7]);
    });
    it('removes a node with two children using the in-order successor', () => {
      const tree = build(FIXED);
      expect(tree.delete(3)).toBe(true);
      expect([...tree.levelOrder()]).toEqual([8, 4, 10, 1, 6, 14, 7, 13]);
      expect([...tree.inOrder()]).toEqual([1, 4, 6, 7, 8, 10, 13, 14]);
    });
    it('removes the root, including a successor that is the direct right child', () => {
      const tree = build([2, 1, 3]);
      expect(tree.delete(2)).toBe(true);
      expect([...tree.levelOrder()]).toEqual([3, 1]);
      const single = build([1]);
      expect(single.delete(1)).toBe(true);
      expect(single.isEmpty()).toBe(true);
      expect(single.min()).toBeUndefined();
    });
    it('removes a root that has only a left child', () => {
      const tree = build([2, 1]);
      expect(tree.delete(2)).toBe(true);
      expect([...tree]).toEqual([1]);
    });
    it('returns false and does not notify when absent', () => {
      const tree = build([1, 2]);
      const listener = vi.fn();
      tree.subscribe(listener);
      expect(tree.delete(9)).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      expect(tree.size).toBe(2);
    });
    it('notifies once on success', () => {
      const tree = build([1, 2]);
      const listener = vi.fn();
      tree.subscribe(listener);
      tree.delete(1);
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('queries', () => {
    const tree = build(FIXED);
    it('has', () => {
      expect(tree.has(7)).toBe(true);
      expect(tree.has(5)).toBe(false);
    });
    it('min and max', () => {
      expect(tree.min()).toBe(1);
      expect(tree.max()).toBe(14);
      expect(new BinarySearchTree<number>().min()).toBeUndefined();
      expect(new BinarySearchTree<number>().max()).toBeUndefined();
    });
    it('floor returns the greatest value <= v', () => {
      expect(tree.floor(7)).toBe(7);
      expect(tree.floor(9)).toBe(8);
      expect(tree.floor(100)).toBe(14);
      expect(tree.floor(0)).toBeUndefined();
    });
    it('ceiling returns the smallest value >= v', () => {
      expect(tree.ceiling(7)).toBe(7);
      expect(tree.ceiling(11)).toBe(13);
      expect(tree.ceiling(0)).toBe(1);
      expect(tree.ceiling(15)).toBeUndefined();
    });
    it('height is 0 when empty and 1 for a single node', () => {
      expect(new BinarySearchTree<number>().height()).toBe(0);
      expect(build([1]).height()).toBe(1);
      expect(tree.height()).toBe(4);
    });
    it('clear empties the tree and notifies only when non-empty', () => {
      const t = build([1, 2]);
      const listener = vi.fn();
      t.subscribe(listener);
      t.clear();
      t.clear();
      expect(listener).toHaveBeenCalledTimes(1);
      expect(t.size).toBe(0);
      expect(t.isEmpty()).toBe(true);
    });
    it('supports a custom comparator', () => {
      const t = new BinarySearchTree<string>((a, b) => b.localeCompare(a));
      for (const s of ['b', 'c', 'a']) t.add(s);
      expect([...t]).toEqual(['c', 'b', 'a']);
    });
  });

  describe('range', () => {
    // 8(3(1, 6(4, 7)), 10(-, 14(13, -)))
    const tree = build(FIXED);

    it('yields low <= e < high in ascending order (half-open)', () => {
      expect([...tree.range(4, 10)]).toEqual([4, 6, 7, 8]);
      expect([...tree.range(2, 4)]).toEqual([3]);
      expect([...tree.range(5, 13)]).toEqual([6, 7, 8, 10]);
      expect([...tree.range(-100, 100)]).toEqual(tree.toArray());
    });

    it('is empty when nothing falls in the range, or when low equals high', () => {
      expect([...tree.range(15, 20)]).toEqual([]);
      expect([...tree.range(-5, 1)]).toEqual([]);
      expect([...tree.range(11, 13)]).toEqual([]);
      expect([...tree.range(7, 7)]).toEqual([]);
      expect([...new BinarySearchTree<number>().range(0, 10)]).toEqual([]);
    });

    it('throws RangeError at call time when low sorts after high', () => {
      expect(() => tree.range(10, 4)).toThrow(RangeError);
    });

    it('follows the comparator, not the natural order', () => {
      const desc = new BinarySearchTree<number>((a, b) => b - a);
      for (const v of FIXED) desc.add(v);
      expect([...desc.range(10, 4)]).toEqual([10, 8, 7, 6]);
      expect(() => desc.range(4, 10)).toThrow(RangeError);
    });

    it('is lazy: break stops the walk and later comparator calls', () => {
      const compare = vi.fn((a: number, b: number) => a - b);
      const t = new BinarySearchTree<number>(compare);
      for (const v of FIXED) t.add(v);
      compare.mockClear();
      const gen = t.range(1, 100);
      expect(compare).toHaveBeenCalledTimes(1); // the low/high check only
      for (const v of gen) {
        if (v === 1) break;
      }
      const afterBreak = compare.mock.calls.length;
      expect(afterBreak).toBeLessThan(10);
      expect(compare).toHaveBeenCalledTimes(afterBreak);
    });

    it('fails fast after a mutation, captured when called', () => {
      const t = build(FIXED);
      const gen = t.range(1, 100);
      t.add(100);
      expect(() => gen.next()).toThrow(ConcurrentModificationError);
    });

    it('does not notify listeners', () => {
      const t = build(FIXED);
      const listener = vi.fn();
      t.subscribe(listener);
      expect([...t.range(1, 100)]).toHaveLength(FIXED.length);
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('generators', () => {
    it('are lazy: traversals never call the comparator and break stops early', () => {
      const compare = vi.fn((a: number, b: number) => a - b);
      const tree = new BinarySearchTree<number>(compare);
      for (const v of FIXED) tree.add(v);
      const before = compare.mock.calls.length;
      for (const v of tree.inOrder()) {
        if (v === 3) break;
      }
      expect(compare.mock.calls.length).toBe(before);
    });
    it('counts visit only for nodes actually pulled', () => {
      const tree = build(FIXED);
      const counts: string[] = [];
      attachProbe(tree, { count: (e) => counts.push(e) });
      for (const v of tree.levelOrder()) {
        if (v === 10) break;
      }
      expect(counts.filter((e) => e === 'visit')).toHaveLength(3);
    });
    it('throw ConcurrentModificationError on the next() after a mutation', () => {
      for (const kind of [
        'preOrder',
        'inOrder',
        'postOrder',
        'levelOrder',
      ] as const) {
        const tree = build(FIXED);
        const gen = tree[kind]();
        gen.next();
        tree.add(100);
        expect(() => gen.next()).toThrow(ConcurrentModificationError);
      }
    });
    it('captures modCount when called, not on first next()', () => {
      const tree = build(FIXED);
      const gen = tree.inOrder();
      tree.add(100);
      expect(() => gen.next()).toThrow(ConcurrentModificationError);
    });
    it('later mutations do not throw after an abandoned generator', () => {
      const tree = build(FIXED);
      const gen = tree.inOrder();
      gen.next();
      gen.return(undefined);
      expect(() => tree.add(99)).not.toThrow();
    });
  });

  describe('probe', () => {
    function probed(tree: BinarySearchTree<number>): Record<string, number> {
      const counts: Record<string, number> = { visit: 0, compare: 0 };
      attachProbe(tree, {
        count: (e, n = 1) => {
          counts[e] = (counts[e] ?? 0) + n;
        },
      });
      return counts;
    }

    it('counts one visit per yielded node and no compare for traversals', () => {
      const tree = build([2, 1, 3]);
      const counts = probed(tree);
      expect([...tree.inOrder()]).toEqual([1, 2, 3]);
      expect(counts).toEqual({ visit: 3, compare: 0 });
    });

    it('counts one visit per node expanded by a search, and one compare per comparator call', () => {
      // 8(3(1, 6(4, 7)), 10(-, 14(13, -)))
      const tree = build(FIXED);
      const counts = probed(tree);
      expect(tree.has(7)).toBe(true); // 8, 3, 6, 7
      expect(counts).toEqual({ visit: 4, compare: 4 });
      expect(tree.floor(12)).toBe(10); // 8, 10, 14, 13
      expect(counts).toEqual({ visit: 8, compare: 8 });
      expect(tree.ceiling(2)).toBe(3); // 8, 3, 1
      expect(counts).toEqual({ visit: 11, compare: 11 });
      expect(tree.min()).toBe(1); // 8, 3, 1: no comparator involved
      expect(tree.max()).toBe(14); // 8, 10, 14
      expect(counts).toEqual({ visit: 17, compare: 11 });
      expect(new BinarySearchTree<number>().min()).toBeUndefined();
    });

    it('range expands each node at most once and skips subtrees outside the bounds', () => {
      // 8(3(1, 6(4, 7)), 10(-, 14(13, -)))
      const tree = build(FIXED);
      const counts = probed(tree);
      expect([...tree.range(4, 8)]).toEqual([4, 6, 7]);
      // Expanded: 8, 3, 6, 4, 7. Skipped: 1 (left of 3, below low) and the subtree of 10.
      // Compares: 1 bounds check, 5 against low while descending, 4 against high (4, 6, 7, 8).
      expect(counts).toEqual({ visit: 5, compare: 10 });
    });

    it('counts the descent of add and delete, including the successor search', () => {
      const tree = build(FIXED);
      const counts = probed(tree);
      tree.add(5); // 8, 3, 6, 4
      expect(counts).toEqual({ visit: 4, compare: 4 });
      tree.delete(3); // 8, 3 found; successor: 6, 4
      expect(counts).toEqual({ visit: 8, compare: 6 });
      expect(tree.add(8)).toBe(false); // 8 only
      expect(counts).toEqual({ visit: 9, compare: 7 });
    });
  });

  describe('degenerate depth (no stack overflow)', () => {
    it('handles ascending inserts, traversals, height and delete iteratively', () => {
      // Building a degenerate tree is O(n²): 10 000 nodes take ~3 s under coverage, while
      // 30 000 took ~25 s, too slow for every CI run.
      const n = 10_000;
      const tree = new BinarySearchTree<number>((a, b) => a - b);
      for (let i = 0; i < n; i++) tree.add(i);
      expect([...tree.inOrder()]).toHaveLength(n);
      expect([...tree.preOrder()]).toHaveLength(n);
      expect([...tree.postOrder()]).toHaveLength(n);
      expect([...tree.levelOrder()]).toHaveLength(n);
      expect(tree.height()).toBe(n);
      expect([...tree.range(n - 100, n)]).toHaveLength(100);
      expect(tree.delete(0)).toBe(true);
      expect(tree.size).toBe(n - 1);
    }, 30_000);
  });

  describe('properties', () => {
    it('inOrder equals the sorted unique input; size matches', () => {
      fc.assert(
        fc.property(fc.array(fc.integer()), (values) => {
          const tree = build(values);
          const expected = [...new Set(values)].sort((a, b) => a - b);
          expect([...tree]).toEqual(expected);
          expect(tree.size).toBe(expected.length);
        }),
      );
    });
    it('range equals filtering the sorted elements by low <= e < high', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer({ min: -50, max: 50 })),
          fc.integer({ min: -60, max: 60 }),
          fc.integer({ min: -60, max: 60 }),
          (values, a, b) => {
            const [low, high] = a <= b ? [a, b] : [b, a];
            const tree = build(values);
            const expected = [...tree].filter((v) => v >= low && v < high);
            expect([...tree.range(low, high)]).toEqual(expected);
          },
        ),
      );
    });
    it('deleting a random subset leaves the sorted remainder', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer()),
          fc.array(fc.integer()),
          (values, removals) => {
            const tree = build(values);
            for (const r of removals) tree.delete(r);
            const gone = new Set(removals);
            const expected = [...new Set(values)]
              .filter((v) => !gone.has(v))
              .sort((a, b) => a - b);
            expect([...tree]).toEqual(expected);
            expect(tree.size).toBe(expected.length);
          },
        ),
      );
    });
  });

  describe('types', () => {
    type Item = { id: number };

    it('makes the comparator optional only for numbers and strings', () => {
      expectTypeOf(
        BinarySearchTree<number>,
      ).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<number> | undefined]
      >();
      expectTypeOf(
        BinarySearchTree<string>,
      ).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<string> | undefined]
      >();
      expectTypeOf(BinarySearchTree<Item>).constructorParameters.toEqualTypeOf<
        [compare: Comparator<Item>]
      >();
      expectTypeOf(BinarySearchTree.from([1])).toEqualTypeOf<
        BinarySearchTree<number>
      >();

      // @ts-expect-error objects have no natural order: a comparator is required
      expect(new BinarySearchTree<Item>().size).toBe(0);
      // @ts-expect-error same for from()
      expect(BinarySearchTree.from([{ id: 1 }]).size).toBe(1);
    });

    it('infers the element type from the source before checking the comparator', () => {
      const tree = BinarySearchTree.from(
        [{ id: 2 }, { id: 1 }, { id: 2 }],
        (a, b) => a.id - b.id,
      );
      expectTypeOf(tree).toEqualTypeOf<BinarySearchTree<Item>>();
      expect(tree.toArray()).toEqual([{ id: 1 }, { id: 2 }]);
    });
  });
});
