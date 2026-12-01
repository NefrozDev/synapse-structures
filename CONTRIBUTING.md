# Contributing

Thanks for your interest. This repository is a small Nx monorepo with two packages:

- `packages/structures`: the core library (zero runtime dependencies, ESM-only, built with tsup).
- `packages/structures-angular`: the Angular 22 signals layer (built with ng-packagr).

## Setup

You need Node.js >= 22.22 and npm.

```sh
git clone <your fork>
cd synapse-structures
npm ci
```

## Everyday commands

Always go through Nx, so that dependencies between projects (the Angular package builds on the core) and caching work:

```sh
npx nx run-many -t lint test build typecheck   # everything CI runs
npx nx affected -t lint test build typecheck   # only what your change touches
npx nx test structures                         # one project, one target
npx nx run structures:docs                     # TypeDoc into dist/docs
npx nx run structures:bench                    # benchmarks (not run in CI)
npx nx format:write                            # Prettier
```

Before opening a pull request, `run-many -t lint test build typecheck` and `structures:docs` must be green.

## Test-driven development

Write the failing test first, watch it fail for the right reason, then write the code that makes it pass. A pull request that adds behavior without a test will be asked for one.

Tests are Vitest specs next to the code (`foo.ts` and `foo.spec.ts`). Beyond the happy path, they should check the observable behavior around it:

- the right number of notifications: one per call that changes state, none for no-ops and reads;
- `ConcurrentModificationError` from live generators when the structure changes underneath them;
- edge cases: empty structures, out-of-range arguments, duplicates;
- the probe counters (`compare`, `rotation`, `resize`, `visit`) for one known operation.

The core package enforces **90 % line and branch coverage**: the build fails below it.

## Rules of the library

- No runtime dependencies in `structures`.
- No `any` in public types. `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` are on.
- Traversals are iterative generators. Nothing recurses over user-sized data.
- Reading from an empty structure returns `undefined`. Invalid arguments throw `RangeError` or a library error class.
- Every export needs a TSDoc comment: `nx run structures:docs` fails on undocumented exports.
- README examples are tested: every `ts` block of a package README must also appear, verbatim, in that package's `readme.spec.ts`. Change both together, or the spec fails.
- Code, comments and commit messages are in English. Comment only what the code cannot say (a non-obvious choice, an invariant).

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org), with the package as scope:

```text
feat(structures): add Deque#at
fix(structures-angular): avoid listener leak when destroyRef is already destroyed
docs: add package READMEs, API docs and benchmarks
build(structures): strip internal members from declarations
```

One logical change per commit. Allowed types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`.

## Pull requests

1. Branch from `main`.
2. Keep the change focused, with its tests and docs.
3. Make sure the commands above pass locally.
4. Describe what changed and why. Mention any change to the public API.

A change to the public API of a released version needs a discussion first.

## License

By contributing you agree that your contribution is licensed under the [MIT license](LICENSE).
