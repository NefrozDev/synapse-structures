# Synapse Structures

Data structures for TypeScript, plus an Angular signals layer.

| Package                                                                  | Description                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------------- |
| [`@synapse-engineering/structures`](packages/structures)                 | Pure TypeScript data structures, zero runtime dependencies |
| [`@synapse-engineering/structures-angular`](packages/structures-angular) | Angular 22 signals layer (standalone, no NgModule)         |

## Development

Requires Node >= 22.22.

```sh
npm ci
npx nx run-many -t lint test build
```

See [the design spec](docs/superpowers/specs/2026-12-01-synapse-structures-design.md).

## License

MIT (c) 2026 Steven De Moor (Synapse Engineering)
