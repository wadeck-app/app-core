# check

`check`: judges the layout, manifest, sources and views of an app-module. Depends on `common/` and `providers/`; `package/` depends on it.

- `check.ts`: `checkModule` and the issue formatting, the entry of the command (`check.test.ts`, `check.bindings.test.ts`, `check.dslVersion.test.ts`, `check.views.test.ts`).
- `views/`: what is said about the views (components, keys, icons, props types, stylesheet).
- `dsl/`: dsl-ui version and imports, typed bindings.
- `rules/`: layer rules, ratchet, known keys of the module's own components.
