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
npx nx run-many -t lint test build typecheck docs   # everything CI runs (plus format:check)
npx nx affected -t lint test build typecheck docs   # only what your change touches
npx nx test structures                         # one project, one target
npx nx run structures:docs                     # TypeDoc into dist/docs
npx nx run structures:bench                    # benchmarks (not run in CI)
npx nx format:write                            # Prettier
```

Before opening a pull request, `nx format:check` and `run-many -t lint test build typecheck docs` must be green.

## What CI runs

On every pull request and every push to `main` (`.github/workflows/ci.yml`, Node 24):

1. `npm ci`
2. `npx nx format:check --base=origin/main`
3. `npx nx run-many -t lint test build typecheck docs`: lint, unit tests with the 90 % coverage gate, builds, type checks and the TypeDoc build (zero warnings allowed).

Benchmarks (`structures:bench`) are not part of CI.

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
- ESLint runs typescript-eslint `strictTypeChecked` (type-aware) on every `.ts` file. Relax a rule only in `eslint.config.mjs`, with a one-line justification.
- Traversals are iterative generators. Nothing recurses over user-sized data.
- Reading from an empty structure, or reading or removing at an out-of-range index (`at`, `removeAt`), returns `undefined`. Other invalid arguments throw `RangeError` or a library error class.
- Every export needs a TSDoc comment: `nx run structures:docs` fails on undocumented exports.
- `packages/structures/package.json` is published as is, so it holds no workspace-only settings (no custom export condition pointing at `src/`). Inside the workspace, TypeScript (and any tool that reads its `paths`) maps `@synapse-engineering/structures` and its `/metrics` entry to their sources through `paths` in `tsconfig.base.json`; plain Node resolves the package to its built `dist/`, which Nx builds first (`dependsOn: ["^build"]`).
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

## Releasing (maintainer)

Releases are manual: run the **Release** workflow from the Actions tab, on `main` (the job is skipped on any other branch). It installs with `npm ci --ignore-scripts`, re-runs lint and tests, builds both packages, then runs `nx release` (conventional commits, independent versions, one changelog and GitHub release per package, tags `<project>@<version>`) and publishes to npm with trusted publishing (OIDC) and provenance. No npm token is stored in the repository. Run it with `dry-run` first (the default).

Things the workflow relies on:

- **CI has passed on the `main` commit you release.** The release job only re-runs lint and tests; formatting, type checks, the TypeDoc build and the coverage gate are checked by CI on `main`. Wait for that run to be green before starting a release.
- **The release commit can be pushed to `main`.** `nx release` commits the version bumps and changelogs, then pushes that commit and its tags with the workflow's `GITHUB_TOKEN`. If `main` is protected (required reviews or status checks), allow that push: add `github-actions[bot]` (or the GitHub Actions app) to the bypass list of the branch protection rule or ruleset, or the push is rejected and the release fails.
- **Version bumps follow plain SemVer, even in 0.x.** `adjustSemverBumpsForZeroMajorVersion` is off in `nx.json`: `fix` bumps the patch, `feat` the minor (0.1.2 → 0.2.0), and a breaking change (`feat!` or a `BREAKING CHANGE:` footer) the major, so it publishes 1.0.0. To keep a breaking change in 0.x, start the workflow with an explicit `version` (for example `0.3.0`) and the `project` it applies to: left on `all`, every package gets that version. Release from the workflow rather than a terminal, which would publish without trusted publishing or provenance.
- **The Angular package accepts any 0.x core.** Its peer range on `@synapse-engineering/structures` is `>=0.1.0 <1.0.0`, because a `^0.1.0` range would exclude 0.2.0. `nx release` keeps a range that still matches the new version and stops the release when it does not, so widen the range (for example to `>=0.1.0 <2.0.0` or `^1.0.0`) before releasing a new core major.
- **The `repository` fields exist, even for a dry run.** `scripts/check-release-metadata.mjs` runs before anything else, dry run included, and stops the workflow when a package has no `repository.url` (see the checklist below).

One-time setup, done for 0.1.0 (kept as a record if the repository or the packages move):

- [x] Create the public GitHub repository and push `main`.
- [x] Add `repository`, `homepage` and `bugs` to both `packages/*/package.json`. npm provenance rejects a package whose `repository.url` does not match the repository that built it (`git+https://github.com/NefrozDev/synapse-structures.git`); the release workflow fails fast if it is missing. Update them if the repository moves.
- [x] Restore TypeDoc source links (`sourceLinkTemplate` in `typedoc.json`).
- [x] On npmjs.com, configure a trusted publisher for each package (`@synapse-engineering/structures` and `@synapse-engineering/structures-angular`): owner and repository, workflow file `release.yml`, no environment.
- [x] For the very first release (no tags yet), start the workflow with `first-release` ticked: it publishes both packages at 0.1.0. If npm only lets you configure a trusted publisher for an existing package, publish 0.1.0 once by hand, then tag `structures@0.1.0` and `structures-angular@0.1.0` on that commit and use the normal workflow from then on. (0.1.0 went the manual way; 0.1.1 onwards came from the workflow.)

## License

By contributing you agree that your contribution is licensed under the [MIT license](LICENSE).
