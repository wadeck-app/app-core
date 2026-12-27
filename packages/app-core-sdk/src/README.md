# src

Sources of the published SDK. One entry per `exports` key of `package.json`; `scripts/bundle.mjs` maps each entry to its file.

- `index.ts`: main entry, re-exports types and schemas of app-core-server.
- `sdk.test.ts`: tests of the main entry (also reads `dist/index.bundle.js`).
- `register.ts`, `register.test.ts`: `register` subpath, registers a module with app-core.
- `violations.ts`: `violations` subpath, manifest rule for the violations runner.
- `indicators.ts`, `indicators.test.ts`: `indicators` subpath, indicators set by a page.
- `alerts.ts`, `alertSpec.ts` and tests: `alerts` subpath, floating alerts.
- `shell.ts`, `shell.test.ts`: `shell` subpath, PIN-aware fetcher and elevate.
- `scenarios.ts`, `scenarios.test.ts`: `scenarios` subpath, mock backends.
- `host-types.ts`: `host-types` subpath, re-exports `hostTypes/`.
- `hostTypes/`: typed http source and action types.
