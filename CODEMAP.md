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
| PIN, tokens, lockout, guards, auth routes | `src/auth/` |
| `/api/modules`, `/api/slots` routes | `src/routes/` |

Commands (from `packages/server`): `../../node_modules/.bin/tsc --build` (build), `../../node_modules/.bin/vitest run`, `../../node_modules/.bin/tsc --noEmit -p tsconfig.tests.json`.
