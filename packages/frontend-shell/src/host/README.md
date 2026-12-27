# host

What the shell exposes to the modules it loads (their pages run inside the shell's window).

- `registry.ts`: component registry (built-in dsl-ui entries from `generated/`, module components added at run time); kept across hot updates (`registry.hmr.test.ts`).
- `sharedGlobals.ts`: the `window.__APP_CORE_SHARED__` object (fetcher, elevate, scenario fetcher) a module bundle reads (`sharedGlobals.scenario.test.ts`).
- `hostContexts.ts`: which dsl-ui host contexts the shell provides; written to `build-info.json` by the build.
- `useModuleLibs.tsx`: loads and swaps the dsl-lib bundles of the modules (`moduleLibs.test.tsx`).
- `moduleFonts.ts`: `@font-face` rules of the fonts modules ship.
- `shellApi.test.ts`: keeps the sdk `/shell` entry equal to what the shell provides.
