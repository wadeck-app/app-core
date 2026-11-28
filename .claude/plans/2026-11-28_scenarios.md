# Scenarios: a page with mock data and a mock backend, in the browser

Requested by the user through machine-owner (module "machine", Candidacies page: states too painful to reach for real). Decisions of the user, in order: the page stays alive (interactions work) on mock data; the mock lives in the browser (React side), never in Node; `package` embeds it; app-core loads it only in DEV mode (Vite dev server) or with a flag (like the A/B dock).

## Contract (module side)

- `src/dsl-scenarios/index.ts`: browser TypeScript (may import `src/commons`, no Node builtins, checked by `check`), default export `defineScenarios([...])` from `@wadeck-app/app-core-sdk/scenarios`.
- A scenario: `{ id, label, hint?, pages?, create() }`. `pages`: module page paths it applies to (absent: every page of the module). `create()` returns a fresh instance each time it is picked or reset: `{ routes, state? }`.
  - `routes`: `"GET /api/modules/<id>/candidacies/:id": (request) => response`. `request`: `{ method, path, params, query, body }`. `response`: `{ status?, body?, delayMs? }` (default 200); a handler may be async and may keep its state in a closure, so an action changes what the next GET returns.
  - `state`: `scenarioState` of the page runner (`$vars` keys / action `resultKey` seeded when the page mounts).
- Typed requests and responses are shared with the real backend through `src/commons`.

## Packaging and serving

- `package` builds `src/dsl-scenarios/index.ts` as a separate browser entry `scenarios.js` (same externals as `dslLib`), writes `scenarios: { entry }` in the built manifest. It is embedded in the published module.
- `GET /api/modules` summary carries `scenariosUrl` (like the dsl-lib entry). The server never imports it.
- `serve`, `dev`, standalone: flag `--scenarios`; `GET /api/shell-settings` answers `scenarios: boolean`.

## Shell

- Active when `import.meta.env.DEV` or `settings.scenarios`. Otherwise: nothing is downloaded, the fetcher is untouched, no dock row.
- Active: `<AbExperiments enabled viewTests={abTests||DEV}>` (dsl-ui >= 411), one row "Scenario" per page (`useAbTest` + `useRegisterAbTests`, keyed by page, options = scenarios of the page + "Real data"), action "Reset scenario" (`AbTest.actions`), badge "Scenario: <label>" in the page frame.
- The page fetcher answers from the scenario routes (no match: explicit error 404 naming the request, never a silent pass-through to the real backend).

## Steps (each: tests first, CI, update, real browser)

1. SDK `scenarios` subpath (types, `defineScenarios`, route matcher) + dsl 411.
2. `package` / `check` / manifest / `scenariosUrl` / `--scenarios` flag and shell-settings.
3. Shell runtime: loader, scenario fetcher, dock row, reset, badge.
4. Docs (module-authoring.md), a fixture module, e2e in Chrome; contract and version to machine-owner.
