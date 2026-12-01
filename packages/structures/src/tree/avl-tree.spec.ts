import fc from 'fast-check';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { Comparator } from '../core/compare';
import { ConcurrentModificationError } from '../core/errors';
import { attachProbe } from '../core/probe';
import { AVLTree } from './avl-tree';
import { BinarySearchTree } from './binary-search-tree';

const FIXED = [8, 3, 10, 1, 6, 14, 4, 7, 13];
const num = (a: number, b: number): number => a - b;

function build(values: number[]): AVLTree<number> {
  return AVLTree.from(values);
}

function recordProbe(tree: AVLTree<number>): Record<string, number> {
  const counts: Record<string, number> = {};
  attachProbe(tree, {
    count: (e, n = 1) => {
      counts[e] = (counts[e] ?? 0) + n;
    },
  });
  return counts;
}

describe('AVLTree', () => {
  describe('rotations', () => {
    it('single rotation: ascending inserts 1,2,3 rotate once into 2(1,3)', () => {
      const tree = new AVLTree<number>();
      tree.add(1);
      tree.add(2);
      const counts = recordProbe(tree);
      tree.add(3);
      expect(counts['rotation']).toBe(1);
      expect([...tree.preOrder()]).toEqual([2, 1, 3]);
    });
    it('single rotation, mirrored: descending inserts', () => {
      const tree = build([3, 2, 1]);
      expect([...tree.preOrder()]).toEqual([2, 1, 3]);
    });
    it('double rotation counts as two rotations (left-right and right-left)', () => {
      const tree = new AVLTree<number>();
      tree.add(3);
      tree.add(1);
      const counts = recordProbe(tree);
      tree.add(2);
      expect(counts['rotation']).toBe(2);
      expect([...tree.preOrder()]).toEqual([2, 1, 3]);

      const rl = new AVLTree<number>();
      rl.add(1);
      rl.add(3);
      const rlCounts = recordProbe(rl);
      rl.add(2);
      expect(rlCounts['rotation']).toBe(2);
      expect([...rl.preOrder()]).toEqual([2, 1, 3]);
    });
    it('a rotation-triggering add notifies exactly once', () => {
      const tree = build([1, 2]);
      const listener = vi.fn();
      tree.subscribe(listener);
      tree.add(3);
      expect(listener).toHaveBeenCalledTimes(1);
    });
    it('deletion rebalances and keeps invariants', () => {
      const tree = build([4, 2, 6, 1, 3, 5, 7, 8]);
      const counts = recordProbe(tree);
      expect(tree.delete(1)).toBe(true);
      expect(tree.delete(3)).toBe(true);
      expect(counts['rotation']).toBeGreaterThan(0);
      tree.__checkInvariants();
      expect([...tree]).toEqual([2, 4, 5, 6, 7, 8]);
    });
    it('deletion where the heavy child is balanced rotates exactly once', () => {
      // Removing 9 makes 6 left-heavy by 2, but its left child (3) has balance factor 0.
      const tree = build([6, 3, 8, 2, 4, 9, 1, 5]);
      const counts = recordProbe(tree);
      tree.delete(9);
      expect(counts['rotation']).toBe(1);
      tree.__checkInvariants();
      expect([...tree]).toEqual([1, 2, 3, 4, 5, 6, 8]);
    });
  });

  describe('height', () => {
    it('is 0 when empty, 1 for a single node, and equals BST height on a balanced input', () => {
      expect(new AVLTree<number>().height()).toBe(0);
      expect(build([1]).height()).toBe(1);
      expect(build(FIXED).height()).toBe(BinarySearchTree.from(FIXED).height());
    });
    it('stays logarithmic after 100 000 ascending inserts', () => {
      const n = 100_000;
      const tree = new AVLTree<number>(num);
      for (let i = 0; i < n; i++) tree.add(i);
      expect(tree.size).toBe(n);
      expect(tree.height()).toBeLessThanOrEqual(1.45 * Math.log2(n + 2));
      tree.__checkInvariants();

      // A small range only expands O(log n + k) nodes, not the whole tree.
      let visits = 0;
      attachProbe(tree, {
        count: (e, by = 1) => {
          if (e === 'visit') visits += by;
        },
      });
      expect([...tree.range(50_000, 50_010)]).toEqual(
        Array.from({ length: 10 }, (_, i) => 50_000 + i),
      );
      expect(visits).toBeLessThanOrEqual(2 * tree.height() + 10);
    }, 30_000);
  });

  describe('traversals', () => {
    const tree = build(FIXED);
    it('inOrder is sorted and is the default iteration', () => {
      const sorted = [1, 3, 4, 6, 7, 8, 10, 13, 14];
      expect([...tree.inOrder()]).toEqual(sorted);
      expect([...tree]).toEqual(sorted);
      expect(tree.toArray()).toEqual(sorted);
    });
    it('pre, post and level order visit every node exactly once', () => {
      for (const kind of ['preOrder', 'postOrder', 'levelOrder'] as const) {
        expect([...tree[kind]()].sort(num)).toEqual([
          1, 3, 4, 6, 7, 8, 10, 13, 14,
        ]);
      }
    });
    it('pre and level order start at the root; post order ends at the root', () => {
      const root = [...tree.preOrder()][0];
      expect([...tree.levelOrder()][0]).toBe(root);
      expect([...tree.postOrder()].at(-1)).toBe(root);
    });
    it('traversals of an empty tree yield nothing', () => {
      const empty = new AVLTree<number>();
      expect([
        ...empty.preOrder(),
        ...empty.inOrder(),
        ...empty.postOrder(),
        ...empty.levelOrder(),
      ]).toEqual([]);
    });
  });

  describe('add and delete', () => {
    it('add returns true and notifies once on a new element', () => {
      const tree = new AVLTree<number>();
      const listener = vi.fn();
      tree.subscribe(listener);
      expect(tree.add(5)).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(tree.size).toBe(1);
    });
    it('add returns false, does not notify and keeps size on a duplicate', () => {
      const tree = build([5, 3]);
      const listener = vi.fn();
      tree.subscribe(listener);
      expect(tree.add(3)).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      expect(tree.size).toBe(2);
    });
    it('delete removes leaf, one-child, two-children and root nodes', () => {
      const tree = build(FIXED);
      expect(tree.delete(13)).toBe(true);
      expect(tree.delete(14)).toBe(true);
      expect(tree.delete(3)).toBe(true);
      expect(tree.delete(tree.min() as number)).toBe(true);
      tree.__checkInvariants();
      const root = [...tree.preOrder()][0] as number;
      expect(tree.delete(root)).toBe(true);
      tree.__checkInvariants();
      expect(tree.size).toBe(4);
      const single = build([1]);
      expect(single.delete(1)).toBe(true);
      expect(single.isEmpty()).toBe(true);
      expect(single.height()).toBe(0);
      expect(single.min()).toBeUndefined();
    });
    it('delete returns false and does not notify when absent', () => {
      const tree = build([1, 2]);
      const listener = vi.fn();
      tree.subscribe(listener);
      expect(tree.delete(9)).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      expect(tree.size).toBe(2);
    });
    it('delete notifies exactly once even when it rotates', () => {
      const tree = build([2, 1, 3, 4]);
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
      expect(new AVLTree<number>().min()).toBeUndefined();
      expect(new AVLTree<number>().max()).toBeUndefined();
    });
    it('floor and ceiling', () => {
      expect(tree.floor(9)).toBe(8);
      expect(tree.floor(0)).toBeUndefined();
      expect(tree.floor(7)).toBe(7);
      expect(tree.ceiling(11)).toBe(13);
      expect(tree.ceiling(15)).toBeUndefined();
      expect(tree.ceiling(7)).toBe(7);
    });
    it('clear empties the tree and notifies only when non-empty', () => {
      const t = build([1, 2]);
      const listener = vi.fn();
      t.subscribe(listener);
      t.clear();
      t.clear();
      expect(listener).toHaveBeenCalledTimes(1);
      expect(t.size).toBe(0);
      expect(t.height()).toBe(0);
    });
    it('supports a custom comparator', () => {
      const t = new AVLTree<string>((a, b) => b.localeCompare(a));
      for (const s of ['b', 'c', 'a']) t.add(s);
      expect([...t]).toEqual(['c', 'b', 'a']);
    });
  });

  describe('generators and probe', () => {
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
    it('counts visit per yielded node and no compare for traversals', () => {
      const tree = build([2, 1, 3]);
      const counts = recordProbe(tree);
      expect([...tree.inOrder()]).toEqual([1, 2, 3]);
      expect(counts['visit']).toBe(3);
      expect(counts['compare']).toBeUndefined();
    });
    it('counts one visit per node expanded by a search', () => {
      const tree = build([2, 1, 3]);
      const counts = recordProbe(tree);
      tree.has(3); // 2, 3
      expect(counts).toEqual({ compare: 2, visit: 2 });
      tree.min(); // 2, 1
      tree.max(); // 2, 3
      expect(counts).toEqual({ compare: 2, visit: 6 });
      tree.floor(0); // 2, 1
      tree.ceiling(4); // 2, 3
      expect(counts).toEqual({ compare: 6, visit: 10 });
    });
    it('counts the descent of add and delete, including the successor search', () => {
      const tree = build([4, 2, 6, 5, 7]); // 4(2, 6(5, 7))
      const counts = recordProbe(tree);
      tree.add(3); // 4, 2
      expect(counts).toEqual({ compare: 2, visit: 2 });
      tree.delete(4); // 4 found; successor: 6, 5
      expect(counts['compare']).toBe(3);
      expect(counts['visit']).toBe(5);
    });
    it('counts compare on add and rotation on 1,2,3', () => {
      const tree = new AVLTree<number>();
      const counts = recordProbe(tree);
      for (const v of [1, 2, 3]) tree.add(v);
      expect(counts['compare']).toBe(3);
      expect(counts['rotation']).toBe(1);
    });
  });

  describe('properties', () => {
    it('random add/delete sequences keep AVL invariants and match a sorted-set model', () => {
      const op = fc.record({
        add: fc.boolean(),
        value: fc.integer({ min: -50, max: 50 }),
      });
      fc.assert(
        fc.property(fc.array(op, { maxLength: 300 }), (ops) => {
          const tree = new AVLTree<number>();
          const model = new Set<number>();
          for (const { add, value } of ops) {
            if (add) {
              expect(tree.add(value)).toBe(!model.has(value));
              model.add(value);
            } else {
              expect(tree.delete(value)).toBe(model.has(value));
              model.delete(value);
            }
            tree.__checkInvariants();
          }
          const expected = [...model].sort(num);
          expect([...tree]).toEqual(expected);
          expect(tree.size).toBe(expected.length);
        }),
      );
    });
    it('range matches a sorted-set model after random add/delete sequences', () => {
      const op = fc.record({
        add: fc.boolean(),
        value: fc.integer({ min: -50, max: 50 }),
      });
      fc.assert(
        fc.property(
          fc.array(op, { maxLength: 200 }),
          fc.integer({ min: -60, max: 60 }),
          fc.integer({ min: -60, max: 60 }),
          (ops, a, b) => {
            const [low, high] = a <= b ? [a, b] : [b, a];
            const tree = new AVLTree<number>();
            const model = new Set<number>();
            for (const { add, value } of ops) {
              if (add) {
                tree.add(value);
                model.add(value);
              } else {
                tree.delete(value);
                model.delete(value);
              }
            }
            const expected = [...model]
              .filter((v) => v >= low && v < high)
              .sort(num);
            expect([...tree.range(low, high)]).toEqual(expected);
          },
        ),
      );
    });
    it('floor and ceiling match a sorted array model (AVL and BST)', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer({ min: -100, max: 100 })),
          fc.integer({ min: -110, max: 110 }),
          (values, q) => {
            const sorted = [...new Set(values)].sort(num);
            const expectedFloor = [...sorted].reverse().find((v) => v <= q);
            const expectedCeiling = sorted.find((v) => v >= q);
            for (const tree of [
              AVLTree.from(values),
              BinarySearchTree.from(values),
            ]) {
              expect(tree.floor(q)).toBe(expectedFloor);
              expect(tree.ceiling(q)).toBe(expectedCeiling);
            }
          },
        ),
      );
    });
  });

  describe('types', () => {
    type Item = { id: number };

    it('makes the comparator optional only for numbers and strings', () => {
      expectTypeOf(AVLTree<number>).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<number> | undefined]
      >();
      expectTypeOf(AVLTree<string>).constructorParameters.toEqualTypeOf<
        [compare?: Comparator<string> | undefined]
      >();
      expectTypeOf(AVLTree<Item>).constructorParameters.toEqualTypeOf<
        [compare: Comparator<Item>]
      >();
      expectTypeOf(AVLTree.from([1])).toEqualTypeOf<AVLTree<number>>();

      // @ts-expect-error objects have no natural order: a comparator is required
      expect(new AVLTree<Item>().size).toBe(0);
      // @ts-expect-error same for from()
      expect(AVLTree.from([{ id: 1 }]).size).toBe(1);
    });

    it('infers the element type from the source before checking the comparator', () => {
      const tree = AVLTree.from(
        [{ id: 2 }, { id: 1 }, { id: 2 }],
        (a, b) => a.id - b.id,
      );
      expectTypeOf(tree).toEqualTypeOf<AVLTree<Item>>();
      expect(tree.toArray()).toEqual([{ id: 1 }, { id: 2 }]);
    });
  });
});
