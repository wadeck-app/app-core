# package

`package`: builds the publishable `dist-module/` of an app-module. Depends on `common/`, `providers/` and `check/`.

- `package.ts`: the `package` command: runs `check`, bundles backend and dsl-lib, writes the manifest and types (`package.test.ts`, `package.devLib.test.ts`, `package.ratchet.test.ts`, `package.scenarios.test.ts`, `packageE2e.test.ts`, `packageFonts.test.ts`).
- `appCoreShared.ts`: esbuild plugin for the packages the shell provides as singletons to module bundles.
- `sheetPrune.ts`: drops from the module stylesheet the rules the shell sheet already has, and finds the shell sheet (`sheetPrune.test.ts`).
- `requiresExpose.test.ts`: what a module that `requires` another exposes through `check` and `package`.
