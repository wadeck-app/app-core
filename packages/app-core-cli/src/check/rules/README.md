# rules

The rules `check` applies to a module's sources, and the known keys of its own components.

- `moduleViolations.ts`: the dsl-renderer rules about the components a module writes, run in process (`moduleViolations.test.ts`).
- `ratchetCheck.ts`: lets findings of a ratcheted layer rule through while they stay at or under the module's baseline (`ratchetCheck.test.ts`, `ratchetCheck.integration.test.ts`).
- `ownKeys.ts`: computes the known keys of the module's own components with the installed dsl-renderer.
- `libKnownKeys.ts`: the known keys of the components a module brings (its dsl-lib), merged for `check` and `package`.
- `optionalRequires.test.ts`: `check` and `package` with an optional `requires` that is not installed.
