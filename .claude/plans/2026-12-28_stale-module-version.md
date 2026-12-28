# CORE-118: module build on API calls

## Already works (no change)

| Case | Behaviour |
|---|---|
| Module changes | SSE `modules` event, `GET /api/modules` refetched |
| SSE dropped, server restarted | refetch on reconnect, poll as fallback |
| New `dsl-lib` or stylesheet | re-imported and swapped, page state kept |
| New view YAML | runner remounts (keyed on the YAML text) |

The SSE event counter is not read by the shell, so its reset on restart is harmless.

## Gaps

1. Backend-only update, same version: `/api/modules` answers the same bytes, nothing refetches.
2. Backend-only update, new version: list updates, the page's sources are not re-run.
3. New view YAML remounts at once: typed input lost without warning.
4. A write sent before the shell learns of an update is applied by the new backend, silently.

## Build

- Identity `<version>#<n>`, stored in `<configDir>/state/builds/<id>.json` with a content hash (manifest minus `checked`, backend, hooks, views). `n` grows only when the hash changes: a restart or a daemon re-registering the same files keeps it.
- `build` in `GET /api/modules`; header `x-app-core-module-build` on module route answers.
- A write (non GET/HEAD, effect not `read`) carrying another build: 409 `module-stale`, handler not run. No header: unchanged.
- Shell: sends the header from the module list, captured once per call (never replayed with a newer one); a differing answer header refetches the list.
- Page and widgets: new build remounts an untouched view; a touched view stays as it is with a notice and a "Reload view" button.
