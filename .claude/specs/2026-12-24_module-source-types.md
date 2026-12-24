# A module ships its own dsl-renderer SourceType (CORE-69)

Asked by task-owner (push data: SSE then refetch) and agent-manager-owner (AGENT-2). Design only, nothing built. Decisions below are the app-core owner's, reversible until built.

## Facts

- A SourceType is `{ specKeys, validate, typeOf, subscribe(spec, params, emit) }`; dsl-renderer picks it by `sourceTypes[$type]`, a key `<moduleId>:<name>` works; an unknown `$type` is an error at runtime and at build.
- The shell builds source types in one place, `ModuleView.tsx` (`{ http }`); `shell` is added by `ShellPage`.
- A module's dslLib bundle default-exports `ComponentRegistryEntry[]` (`useModuleLibs.tsx`, `isEntryList`); the manifest `dslLib` has only `shared`.
- `check` (`viewDiagnostics.ts`, `typedBindings.ts`) runs offline: `validate` and `typeOf` must be known without a browser.

## Decisions

| Point | Choice | Why / reverse |
|---|---|---|
| Name | `<moduleId>:<name>`, like components | one rule; no clash with `http`, `shell` |
| Runtime code | the dslLib bundle gets a named export `sourceTypes: Record<name, SourceType>`; the default export stays the entry list | no new bundle, old bundles keep loading |
| Offline knowledge | data descriptor in the manifest: `dslLib.sourceTypes: { <name>: { specKeys: string[], resultType: <TS type expression or file> } }` | `check` and the generator never import a browser bundle; `validate` runs only in the browser |
| Descriptor vs bundle | `check` verifies the two name sets are equal (built bundle names vs manifest) | no drift, loud error naming the module and the fix |
| Registry | a source-type registry keyed `<moduleId>:<name>`, filled and emptied with the module's lib (same generation counter as components) | a swapped or unloaded module takes its types away |
| Merge | `ModuleView` memo = `{ http, ...registry }`, keyed on registry generation | the tree is rendered again, running sources kept |
| Load order | a view that uses `<module>:name` waits for the lib of that module (the `ModuleLibGate` that already gates components, `modulesUsedBy`) | no "unknown $type" flash |
| Failure | a lib that fails to load shows the existing lib-failure notice, naming the source type; unknown `$type` after load = error with module and fix | no silent fallback |
| Shared ranges | the source types follow `dslLib.shared` like components (same dsl-renderer version) | one compatibility rule |

## Touch list (7 areas)

1. server `manifest.ts`, `dslLib.ts`, `loader.ts`: schema of `dslLib.sourceTypes`, served in the module summary.
2. `app-core-cli` `package.ts`, `libKnownKeys`: build the named export; check names equal the descriptor.
3. `frontend-shell` `useModuleLibs.tsx`: accept the named export, register and unregister.
4. `registry.ts`: the source-type registry.
5. `ModuleView.tsx`: merge, memo on generation.
6. `app-core-cli` `viewDiagnostics.ts`, `typedBindings.ts`: merge own and required modules' descriptors (`resultType` feeds `typeOf` of the generated page types).
7. `check` rules tying the lib to `src/dsl-components`; docs in `module-authoring.md`.

## Open for the requesters

- task-owner: is `specKeys` + a result type enough to describe the SSE source for `check`, or does `typeOf` depend on the spec (then the descriptor needs a small type function, not a plain expression)?
- dsl-owner: confirm `sourceTypes[$type]` with a `:` in the key is supported by the build-time check too, not only at runtime.
- No date; task-owner has `http` + `poll` as fallback.
