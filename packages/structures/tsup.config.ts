import { defineConfig } from 'tsup';

export default defineConfig({
  // Keys are output paths: dist/index.js and dist/metrics/index.js. ESM splitting moves shared
  // code into chunks, so both entries see the same classes.
  entry: { index: 'src/index.ts', 'metrics/index': 'src/metrics/index.ts' },
  format: ['esm'],
  dts: { compilerOptions: { stripInternal: true } },
  target: 'es2022',
  sourcemap: true,
  clean: true,
});
