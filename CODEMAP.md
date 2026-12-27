# CODEMAP

Dictionary concept -> path. Only `app-core-sdk` is mapped so far; the other packages follow.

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
