/**
 * Guards what the published packages contain. Node resolves `exports` conditions in key order
 * and picks the first match, so `types` must come first (for TypeScript) and `default` last: an
 * `import`-only map makes `require()` fail with ERR_PACKAGE_PATH_NOT_EXPORTED, even though
 * Node >= 22 can `require()` an ES module. The manifest in the repository is the published one,
 * so it must not carry workspace-only conditions: the workspace maps the package names to
 * their sources with `paths` in tsconfig.base.json instead.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

interface Manifest {
  files: string[];
  exports: Record<string, string | Record<string, string>>;
}

// Paths are relative to this file's folder (packages/structures/src).
const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const manifest = JSON.parse(read('../package.json')) as Manifest;

const entries = Object.entries(manifest.exports).filter(
  (entry): entry is [string, Record<string, string>] =>
    typeof entry[1] === 'object',
);

describe('package.json exports', () => {
  it('only points at files the package ships', () => {
    expect(manifest.files).toEqual(['dist']);
    const targets = Object.values(manifest.exports).flatMap((target) =>
      typeof target === 'string' ? [target] : Object.values(target),
    );
    expect(
      targets.filter(
        (target) =>
          !target.startsWith('./dist/') && target !== './package.json',
      ),
    ).toEqual([]);
  });

  it('declares the main and metrics entry points', () => {
    expect(entries.map(([path]) => path)).toEqual(['.', './metrics']);
  });

  it.each(entries)(
    '%s resolves for both import and require: types first, default last',
    (_, conditions) => {
      // Exactly these two: no workspace-only condition pointing at src/, which is not shipped.
      expect(Object.keys(conditions)).toEqual(['types', 'default']);
      expect(conditions['default']).toMatch(/^\.\/dist\/.+\.js$/);
      expect(conditions['types']).toMatch(/^\.\/dist\/.+\.d\.ts$/);
    },
  );
});

describe('LICENSE', () => {
  // npm always packs a LICENSE found at the package root, and ng-packagr copies it from the
  // project root (it refuses assets outside it), so each package keeps a copy of the root file.
  it.each(['../LICENSE', '../../structures-angular/LICENSE'])(
    '%s is an identical copy of the repository LICENSE',
    (copy) => {
      const root = read('../../../LICENSE');
      expect(root).toMatch(/^MIT License/);
      expect(read(copy)).toBe(root);
    },
  );
});
