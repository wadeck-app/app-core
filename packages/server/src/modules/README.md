# modules

The life of a module at run time: registered, loaded, served, reloaded, kept when its folder disappears. Depends on `manifest/`, `config/`, `util/`.

- `loader.ts`: `ModuleManager`, loads a module's backend, runs its hooks, swaps and unloads it (`./loader`).
- `moduleContext.ts`: the `ModuleContext` handed to a module's `setup` (`./moduleContext`).
- `moduleRoutes.ts`: the route registry a module fills and the request type its handlers receive (`./moduleRoutes`).
- `moduleState.ts`: per-module state folder under the config dir (`./moduleState`).
- `dataRollback.ts`: snapshots of a module's `dataDir`, to put the previous version back when an update fails.
- `moduleCache.ts`: the copy of the last good load, used when a registered path is gone.
- `moduleBuild.ts`: the build of a module (`<version>#<n>`), kept in `<configDir>/state/builds/`.
- `registry.ts`: the registry files `<configDir>/modules/<id>.json` (`./registry`).
- `reloadGate.ts`: holds requests to a module while it reloads, 503 after a bound.
- `commonJsBackend.ts`: loads a CommonJS backend so an update can let go of the previous copy.
- `collectGarbage.ts`: forces a collection after an update replaced a backend.

A failed update restores the previous version and its `dataDir`: rules and limits in [module-authoring.md](../../../app-core-sdk/docs/module-authoring.md#failed-update-rollback).
