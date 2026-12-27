# dsl

What `check` says about the dsl-ui a module builds with and how its views bind to its backend.

- `dslVersion.ts`: the installed dsl-ui version of a module, ordering of versions, comparison with the one of the shell (`dslVersion.test.ts`).
- `dslUiImports.ts`: the names a module's sources import from dsl-ui (`dslUiImports.test.ts`).
- `typedBindings.ts`: the typed binding check, a tsc run of the module's own compiler over its views (`typedBindings.tsc.test.ts`).
