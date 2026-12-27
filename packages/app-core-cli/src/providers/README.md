# providers

Modules a module depends on (`--link <package>=<folder>`) and the keys they declare. Depends on `common/`.

- `providers.ts`: the `--link` syntax and the provider declarations.
- `providerKeys.ts`: checks a module's keys against the ones its providers publish (`providerKeys.test.ts`).
