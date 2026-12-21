# Registering a module from a daemon

`@wadeck-app/app-core-sdk/register` is the node-only subpath a daemon (Queue, Orchestrator, Flow...) uses to tell
app-core where its module lives, and to remove it. The main entry of the SDK stays free of node imports.

```ts
import { registerModule, unregisterModule, describeRegistration } from '@wadeck-app/app-core-sdk/register';
```

## API

| Function | What it does |
|---|---|
| `registerModule({ id, manifestPath, env?, timeoutMs?, probeTimeoutMs? })` | `POST /api/modules/register` (also reloads a known module). Resolves to a `RegistrationOutcome`. |
| `unregisterModule({ id, env?, timeoutMs?, probeTimeoutMs? })` | `POST /api/modules/unregister`. Resolves to an `UnregistrationOutcome`. |
| `describeRegistration(outcome, id)` | One log line for either outcome type. |
| `describeRegistrationFailure(err)` | One log line for an error thrown by the two calls above. |
| `resolveAppCorePort(env?)` | The port the two calls would use. |

`id` is the module id: the prefix of its components (`<id>:Name`) and routes. It must start with a letter or
digit and contain only letters, digits, `_` and `-`. `manifestPath` is resolved against the caller's working
directory and sent as an absolute path. `env` defaults to `process.env`. `timeoutMs` (wait for the registration's answer) defaults to 3000; `probeTimeoutMs` (the check described under
`unconfirmed`) defaults to 1000.

## Outcomes

| `status` | Meaning |
|---|---|
| `registered` (`port`, `note?`) | app-core took the module. `note` is set when its answer was missed but `GET /api/modules` then showed the manifest's version. |
| `unconfirmed` (`port`, `failure`, `timeoutMs?`, `detail?`, `loadedVersion?`, `expectedVersion?`) | app-core is reachable but did not answer in time (`failure: 'timeout'`) or the connection broke (`'reset'`). It may have applied the registration: nothing is written; check `GET /api/modules` or register again. |
| `refused` (`port`, `httpStatus`, `reason`, `code?`, `retained?`) | app-core is running and said no; `reason` is its own `error` text. `retained: true` means the previous version of the module keeps running. `code: 'shared-version-mismatch'` (HTTP 422): the module's components were built for other versions of the shared packages (`dslLib.shared`) than app-core's shell provides; registering the same files again changes nothing, rebuild the module or update the shell. |
| `deferred` (`file`) | Nothing listens on the port (connection refused / unknown host); the pickup file it reads at its next start was written. |
| `skipped` (`reason`) | app-core is not installed here; nothing was written. |
| `unregistered` (`port`, `note?`) | app-core removed the module, its routes and its registry file. `note` is set when its answer was missed but it was then seen no longer serving the module. |
| `unconfirmed` (`action: 'unregister'`, `port`, `failure`, `timeoutMs?`, `detail?`, `loadedVersion?`) | app-core is reachable, gave no answer and still serves the module (`loadedVersion`). Nothing was cleared; check `GET /api/modules` or unregister again. |
| `not-registered` (`port`, `reason`) | app-core is running and did not know that id (HTTP 404). |
| `cleared` (`file`) | app-core is not running; the pending pickup file for that id was removed. |

## Rules

- **Port:** `APP_CORE_PORT`, else the `port` in `<config dir>/server.port.json` (the port app-core really
  bound), else `4860` (dev profile; `4850` with `APP_CORE_PROFILE=prod`). A malformed `APP_CORE_PORT` throws; it never falls back to another source.
- **Config dir:** `APP_CORE_CONFIG_DIR`, else `~/.config/app-core-dev` (`~/.config/app-core` with `APP_CORE_PROFILE=prod`).
- **Slow is not down.** app-core answers a registration only after the module's load (teardown, migrate, setup)
  finished, and its routes are live before that. After a timeout or a broken connection, `registerModule` asks
  `GET /api/modules` (`probeTimeoutMs`): the manifest's version is served -> `registered` with a `note`; otherwise
  `unconfirmed`. `GET /api/modules` lists a module that reloads with its previous version and `reloading: true`, so a slow load stays `unconfirmed`.
  Requests to `/api/modules/<id>/*` (routes and `_lib`) during a reload wait for the new version (up to 10 s, `RELOAD_WAIT_MS`); if it did not start or the wait ran out, they get a 503 `{ error, module, reason }`. An unregistered module stays 404.
  Only a refused connection or unknown host means app-core is down: `deferred` or `skipped`.
  `unregisterModule` does the same: after a missing answer, a module no longer served -> `unregistered` with a `note`; still served -> `unconfirmed` (the pending pickup file is left alone); only an unreachable app-core gives `cleared` or `skipped`.
- **Machine token:** both calls read `<config dir>/cli-token` (the config dir `server.port.json` comes from) and send it as `X-App-Core-Token`. No file (a server older than the token): nothing is sent. A file that exists but cannot be read throws. A new server only logs a warning for a request without it, and refuses it with 401 `cli-token-required` when started with `APP_CORE_REQUIRE_CLI_TOKEN=1`; a wrong token is always 401 `cli-token-invalid`. A script or CLI that does not use the SDK sends the content of that file in `X-App-Core-Token` itself (a valid PIN access token in `Authorization: Bearer` also passes). The `reason` of a `refused` outcome is `error: message` when app-core sent both.
- **App-core down is not an error.** The functions reject only for what the caller must fix: an
  invalid id, a malformed `APP_CORE_PORT`, or a manifest that does not exist.
- **Files:** `<config dir>/modules/<id>.json` is written only when app-core is down AND the config dir already
  exists. A machine that never installed app-core gets no app-core folder.

## Example

```ts
import { registerModule, describeRegistration, describeRegistrationFailure } from '@wadeck-app/app-core-sdk/register';

export async function registerWithAppCore(manifestPath: string, log: (line: string) => void): Promise<void> {
  try {
    log(describeRegistration(await registerModule({ id: 'queue', manifestPath }), 'queue'));
  } catch (err) {
    log(describeRegistrationFailure(err)); // the daemon keeps running
  }
}
```

## Before updating a module

`app-core-cli check` and `package` ask the app-core running on this machine (`GET /build-info.json`) which versions of react, react-dom, react-router-dom, dsl-ui and dsl-renderer its shell provides, and print a `warning:` for each `dslLib.shared` range of the module that the shell does not satisfy. The exit code does not change: the module may be meant for another machine. A `refused` outcome with `code: 'shared-version-mismatch'` is the same problem found at registration. An updater should treat any `refused` as a failed update (the old version still runs) and report `describeRegistration(outcome, id)`, not swallow it.

## Dev and prod: two app-cores that share nothing

| | dev (default) | prod |
|---|---|---|
| Select | nothing, or `APP_CORE_PROFILE=dev` | `APP_CORE_PROFILE=prod` |
| Port | 4860 | 4850 |
| Config dir (PIN, auth, logs, modules, port file) | `~/.config/app-core-dev` | `~/.config/app-core` |
| Receives | work in progress, hot reload (`install-local`, `app-core-cli dev`) | published builds, once the CI of the module is green |

Only dev runs on the user's desktop since 2026-12-21: no env is needed, and the prod folder is only a source to copy from (`app-core-cli instance copy`).

- `registerModule`, `unregisterModule` and `resolveAppCorePort` follow `APP_CORE_PROFILE` (an invalid value throws; it never falls back to the other instance).
- `APP_CORE_CONFIG_DIR` and `APP_CORE_PORT` still win over the profile.
- A module is registered on dev while it is worked on; it reaches prod only through its CI, never from a developer's machine.
- `install-local` prints `target: <profile> (config ..., port ...)` first. Once dev comes first (`DEV_FIRST` in `installLocal.ts`), it targets dev by default and refuses prod.
- Tell the two apart at a glance with `<config dir>/instance.json` (all keys optional, read on every request, `GET /api/instance`):
  `{"label": "DEV", "color": "#d97706", "titlePrefix": "dev"}`
  - `label` replaces the bold "app-core" of the top bar (1-24 characters), drawn in `color` (`#rgb` or `#rrggbb`; without it the label stays plain).
  - `titlePrefix` (1-16 characters) is added to every `document.title`, module pages included.
  - These are the defaults: the tag icon of the top bar edits label, colour, size and title prefix in the browser (localStorage, per origin, so dev and prod are separate); "Reset to the defaults" drops them.
  - A bad file (invalid JSON, unknown key, out-of-range value) is logged once by the server and shown as an error notice in the shell; the default look is used until it is fixed.
- What a module saves (`ctx.dataDir`, e.g. the groups of agent-manager) lives in `<config dir>/data/<id>`, so dev starts empty. `app-core-cli data copy <id> [--from prod] [--to dev] [--force]` takes a one-way snapshot of it; nothing is shared live, a write on dev never reaches prod.
- `app-core-cli instance copy [--from prod] [--to dev] [--apply]` brings what prod holds to dev: the module registrations dev lacks, the data of modules (a module linked to prod by `data-links.json` gets its own copy and the link is dropped), the PIN when dev has none. Without `--apply` it only prints the plan; `--apply` backs the dev folder up first (`app-core-dev.backup-<time>`), refuses while either app-core runs, and never writes the prod folder.
