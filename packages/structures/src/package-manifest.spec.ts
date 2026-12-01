/**
 * Guards the published entry points. Node resolves `exports` conditions in key order and picks
 * the first match, so `types` must come first (for TypeScript) and `default` last: an
 * `import`-only map makes `require()` fail with ERR_PACKAGE_PATH_NOT_EXPORTED, even though
 * Node >= 22 can `require()` an ES module.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

interface Manifest {
  exports: Record<string, string | Record<string, string>>;
}

const manifest = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../package.json', import.meta.url)),
    'utf8',
  ),
) as Manifest;

const entries = Object.entries(manifest.exports).filter(
  (entry): entry is [string, Record<string, string>] =>
    typeof entry[1] === 'object',
);

describe('package.json exports', () => {
  it('declares the main and metrics entry points', () => {
    expect(entries.map(([path]) => path)).toEqual(['.', './metrics']);
  });

  it.each(entries)(
    '%s resolves for both import and require: types first, default last',
    (_, conditions) => {
      const keys = Object.keys(conditions);
      expect(
        keys.filter((key) => key !== '@synapse-engineering/source'),
      ).toEqual(['types', 'default']);
      expect(keys.at(-1)).toBe('default');
      expect(conditions['default']).toMatch(/^\.\/dist\/.+\.js$/);
      expect(conditions['types']).toMatch(/^\.\/dist\/.+\.d\.ts$/);
    },
  );
});
