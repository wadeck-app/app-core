# src

The shell: React app built by Vite (`index.html` loads `main.tsx`). Cross-folder imports are `../<folder>/x.js` (folders are one level deep).

- `main.tsx`, `index.css`, `vite-env.d.ts`: entry, global styles, ambient types (`indexCss.test.ts`, `indexHtml.test.ts` check them).
- `componentPropTypes.test.ts`: tests `../componentPropTypes.mjs` (package root) against `generated/`; stays here to keep its path short.
- `generated/`: `entries.tsx`, written by dsl-renderer's `entriesGenerator` at a fixed path: never moved.
- `app/`: root component, routes, error boundary, notifier, settings.
- `modules/`: module list, pages, views, widgets, the Modules page.
- `host/`: what the shell exposes to modules (registry, shared globals, host contexts, libs, fonts).
- `http/`: fetcher, retry, CSRF, server-link state, polling.
- `dashboard/`: the dashboard grid and its widgets.
- `abtests/`: A/B test dock and page.
- `update/`: update control, versions, shell freshness.
- `theme/`: palettes, density, surface depth.
- `testing/`: vitest setup and helpers.
- `actions/`, `alerts/`, `dates/`, `sources/`: unchanged.
- `layout/`: the frame (`menu/`, `trail/`, `topbar/`, `indicators/`).
- `scenarios/`: `session/`, `fetching/`, `controls/`.
- `instance/`: `model/`, `brand/`, `editor/`.
- `auth/`: over the 12-file cap, split pending.
