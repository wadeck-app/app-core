# CODEMAP

Dictionary concept -> path. `app-core-sdk` and `server` are mapped so far; the other packages follow.

## app-core-sdk (`packages/app-core-sdk`)

Published `@wadeck-app/app-core-sdk`: what a module author imports. One `exports` key per entry, built by `scripts/bundle.mjs` (entry -> tsc output map `entrySource`) into `dist/<entry>.bundle.js|.d.ts`.

| Concept | Path |
|---|---|
| Main entry (types and schemas re-exported from app-core-server) | `src/index.ts` |
| Register a module with app-core (node only, `/register`) | `src/register/register.ts` |
| Manifest rule for the violations runner (node only, `/violations`) | `src/violations/violations.ts` |
| Indicators of a menu entry or tab, set by a page (`/indicators`) | `src/indicators/indicators.ts` |
| Floating alerts (`/alerts`) | `src/alerts/alerts.ts`, `src/alerts/alertSpec.ts` |
| PIN-aware fetcher and elevate (`/shell`) | `src/shell/shell.ts` |
| Mock backends for pages (`/scenarios`) | `src/scenarios/scenarios.ts` |
| Typed http source and actions (`/host-types`) | `src/hostTypes/` (entry `host-types.ts`) |

Commands (from `packages/app-core-sdk`): `npm run build` (tsc + bundle), `../../node_modules/.bin/vitest run`.

## server (`packages/server`)

Private `@wadeck-app/app-core-server`: the host (Fastify app, module loader). `exports` keys keep their names; their targets follow the folders. Each folder under `src` has a README.

| Concept | Path |
|---|---|
| Process entry (`tsx watch src/index.ts`), `startServer`, `buildServer` (composition root; stays at the root: it resolves `public/` from its own depth) | `src/index.ts`, `src/start.ts`, `src/server.ts` |
| Tiny shared helpers (errors, isRecord, pathHint, hookTimeout) | `src/util/` |
| Profile (dev/prod), config dir, port and port file, CLI machine token, dev flags, instance label | `src/config/` |
| Manifest schema, contributions and `requires` checks, slot ids, module id, indicator words, load order | `src/manifest/` |
| Module life at run time: `ModuleManager` (`loader.ts`), context, routes registry, state, cache, registry files, reload gate | `src/modules/` |
| Views, dsl-lib bundle serving and shared-version check, A/B test scan | `src/dsl/` |
| Request guard, jitter, conditional GET and etag, CSP, client log route | `src/http/` |
| Self-update state and route | `src/update/` |
| What the CLI checked: minimum CLI version, layer ratchet | `src/checker/` |
| PIN, tokens, lockout, guards, auth routes | `src/auth/` |
| `/api/modules`, `/api/modules` events, `/api/slots` routes | `src/routes/` |
| Helpers of `scripts/dev-all.mjs` | `dev/` |
| Tests (mostly `buildServer` integration tests) | `test/` |

Commands (from `packages/server`): `../../node_modules/.bin/tsc --build` (build), `../../node_modules/.bin/vitest run`, `../../node_modules/.bin/tsc --noEmit -p tsconfig.tests.json`.

## app-core-cli (`packages/app-core-cli`)

Published `@wadeck-app/app-core-cli`. `scripts/bundle.mjs` bundles `dist/cli.js` and `dist/updater-entry.js`; `bin` and `files` do not follow the folders. Cross-folder imports use `#<folder>/*.js` (package `imports`, condition `source` for tsc and vitest). Each folder under `src` has a README.

| Concept | Path |
|---|---|
| Command dispatch, version define, updater entry | `src/cli.ts`, `src/cliVersion.ts`, `src/updater-entry.ts` |
| Helpers shared by commands (output dir, manifest validation, bundled frontend lookup, hidden prompt, data copy) | `src/common/` |
| `--link` providers and their keys | `src/providers/` |
| Background and periodic update, staged health check (bundled into the updater) | `src/update/` |
| Restart of the running server on the new version | `src/update/restart/` |
| `install-local`, `init`, `pin`, login startup | `src/install/` |
| `serve`, standalone application (`--module`), shell version preflight | `src/serve/` |
| `dev` (serve a module, rebuild on change), its required modules, source watcher | `src/dev/` |
| `package` (`dist-module/`), shared-package plugin, stylesheet pruning | `src/package/` |
| `check`: what is said about the views (known components and keys, icons, props types, unused stylesheet) | `src/check/views/` |
| `check`: dsl-ui version and imports of a module, typed bindings | `src/check/dsl/` |
| `check`: layer rules and ratchet, component rules (violations), own and lib known keys | `src/check/rules/` |
| `check` command (`checkModule`, issues) | `src/check/check.ts` |
| `help` and `help standalone` texts | `src/help/` |
| Tray icon, menu, binary lookup | `src/tray/` |
| Test helper (temp app-module) | `src/test-helpers/` |

## frontend-shell (`packages/frontend-shell`)

Private `@wadeck-app/app-core-shell`: the React shell, built by Vite. Folders under `src` are one level deep, so imports across them are `../<folder>/x.js` (no `#` imports needed). `src/generated/` is written by dsl-renderer's `entriesGenerator`: never moved. Entry: `index.html` -> `src/main.tsx`.

| Concept | Path |
|---|---|
| Vitest setup, `settle()` test helper | `src/testing/` |
| Palettes (and `palettes.css`), density, surface depth | `src/theme/` |
| Entry (`index.html` -> `src/main.tsx`), root component and routes (`App.tsx`), frame, not found, error boundary, notifier, settings | `src/main.tsx`, `src/app/` |
| Built-in dsl-ui entries, written by `entriesGenerator` (never moved) | `src/generated/entries.tsx` |
| What modules see: component registry, shared globals, host contexts, module libs and fonts | `src/host/` |
| Client-side HTTP: fetcher (PIN, CSRF), retry, server-link state and notice, error messages, client log report, polling | `src/http/` |
| Dashboard: grid, widget cell/frame/toolbar, drag, layout maths (`dashboardLayout.ts`), hidden widgets and layout state | `src/dashboard/` |
| A/B test dock (`useDockTests`) and the `/ab-tests` page (inventory, places, seen) | `src/abtests/` |
| Update control, versions menu, `build-info.json` reader, stale-tab check (`shellFreshness.ts`) | `src/update/` |
| Module list (`useModules`, `types.ts` = `/api/modules` shape), module pages, views and widgets, the Modules page, unknown components | `src/modules/` |
| Frame: side menu (`menu/`), trail and third-level tabs (`trail/`), top bar (`topbar/`), indicators (`indicators/`) | `src/layout/` |
| Scenarios of a page: load and run (`session/`), answer requests (`fetching/`), flask control (`controls/`) | `src/scenarios/` |
| Instance label, tab title and colour: model (`model/`), brand (`brand/`), configuration popover (`editor/`) | `src/instance/` |
| PIN and access: session token and elevation (`session/`), PIN dialog (`prompt/`), lock and PIN menu (`controls/`) | `src/auth/` |
| Others (not split, under the cap): `actions/`, `alerts/`, `dates/`, `sources/` | `src/actions/`, `src/alerts/`, `src/dates/`, `src/sources/` |
