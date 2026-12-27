# `app-core-cli serve`

Runs the same server as `packages/server`, with the frontend built into this package (`dist/public`), in the foreground. Stop it with Ctrl+C or SIGTERM: each module's `teardown` runs first (errors are logged, never block the stop).

| Setting | Default | Note |
|---|---|---|
| `APP_CORE_PORT` | `4850` | Listens on `127.0.0.1` only. |
| `APP_CORE_CONFIG_DIR` | `~/.config/app-core` | Module registry (`modules/<id>.json`), `server.port.json`, and per module `data/<id>/` and `state/<id>.json`. |
| `APP_CORE_CSP` | `enforce` | `report-only` logs what the policy would block without blocking it; `off` sends no policy (a warning says so). Any other value stops the server at startup. See "Content-Security-Policy". |
| `APP_CORE_HOOK_TIMEOUT_MS` | `30000` | Timeout of a module's import, setup and each lifecycle hook. A value that is not a positive integer stops the server at startup. |
| `APP_CORE_REQUIRE_CLI_TOKEN` | unset (`0`) | `1` makes `POST /api/modules/register\|update\|unregister` answer 401 `cli-token-required` without the machine token or a PIN access token; unset only logs one warning per module id. Any other value stops the server at startup. `GET /api/auth/status` shows the mode as `registerProtection`. |

`<config dir>/cli-token` (32 random bytes in hex, mode 0600; not enforced on Windows) is created at startup when missing and never logged or returned by a route. The SDK's `registerModule` / `unregisterModule` and `app-core-cli dev --watch` send it in `X-App-Core-Token`. A file that is not 64 hex characters stops the server: delete it and start again.

`server.port.json` (`{"pid": ..., "port": ...}`) is written after the server listens and removed on a clean stop. After a forced kill it stays on disk; consumers must check that `pid` is alive.

## Flags

| Flag | Effect |
|---|---|
| `--no-tray` | No tray icon. |
| `--no-update` | No background self-update, and no update check or install in the tray (it shows the version only). `APP_CORE_CLI_NO_UPDATE=1` does the same. Also accepted by `dev`. |
| `--module <dir|manifest.json>` | An application made of one module, see below. |
| `--config-dir <dir>` | With `--module`: where the application keeps its registry, `data/` and `state/`. Default `<app-core-cli config dir>/standalone/<module id>`. Refused without `--module`. |
| `--restart-exit-code <n>` | For a server run by a supervisor: a restart (the tray's Restart, "Restart now", the end of an update) makes it exit with `<n>` (1 to 255; 0 is refused, it is the code of a Quit) instead of starting a detached child, so the supervisor starts the next one. Without a supervisor that restarts on `<n>`, the server just stops: the log says so. See "A server run by an Orchestrator job". |
| `--port <n>` | Port to listen on; wins over `APP_CORE_PORT`. |
| `--ab-tests` | Shows the A/B test dock (`AbTest` nodes and the shell's own tests) in this production build. Off without it. The server prints a line at start and answers `GET /api/shell-settings` with `{"abTests": true, "scenarios": false}`. A tray Restart or an update restart keeps the flag. |
| `--scenarios` | Turns on the scenarios of the modules (mock backends that run in the browser, from `src/dsl-scenarios`) in this production build. Off without it. The server prints a line at start and answers `GET /api/shell-settings` with `{"scenarios": true}`. |

## An application made of one module (`--module`)

`app-core-cli serve --module ./dist-module --no-tray --no-update` serves one built module (what `app-core-cli package` writes; a source manifest is refused with the command to run) and the modules it `requires`, found in the `node_modules` of its package as `dev` does. Nothing else is loaded, and the registry is rewritten at each start, so an application never picks up modules of a global app-core.

- The shell has no dashboard, no module tabs and no "Modules" or "A/B tests" pages; the brand is the module's title, and `/` opens the first page the module adds to the menu (`slot: "nav"`). `GET /api/shell-settings` answers `{"abTests": false, "scenarios": false, "standalone": {"moduleId": "<id>"}}`.
- A module with no `nav` page has nothing to open on: the page says so.
- The module's package ships this as its own command: a `bin` script that resolves `@wadeck-app/app-core-cli/dist/cli.bundle.js` with `createRequire` and runs `serve --module <dist-module> --no-update` plus the arguments it was given. The script, the `package.json` fields and the steps are in `app-core-cli help standalone` (the text is `src/help/helpStandalone.ts`); the script was run against a built module and served it.
- Not covered: a window or installer around the browser, a name or icon other than the module's title, hiding the information menu of the top bar.

`GET /build-info.json` returns `builtAt`, `dslUi`, `dslRenderer` of the bundled frontend.

If the bundled frontend is missing, `serve` exits 1 with a message instead of serving a blank API-only server.

## Content-Security-Policy

Every HTML response (the shell, and any HTML a module route answers) carries `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`; the source and the reason of each directive are in `packages/server/src/http/csp.ts`. A response that has its own policy keeps it and gets this one too.

- Blocked: inline scripts and styles (`<script>`, `<style>`, `style="..."`), `eval`, any other origin (images, fonts, fetch, WebSocket), `data:` and `blob:` URLs, framing, `<base>`, forms to other sites.
- Allowed: files of this origin, which includes every module bundle under `/api/modules/<id>/_lib/`.
- Not isolated: modules from each other. A bundle is a script of this origin and still reads what other modules show (threat model T-04); the policy stops what leaves for another site, injected scripts and framing.
- A violation is posted by the browser to `POST /api/csp-report` and logged once per distinct case: `[csp] blocked "<uri>" (img-src) on /modules/x/y. ...`. `APP_CORE_CSP=report-only` turns a module that breaks into log lines instead of a broken page.
- Vite's dev server (5173) sends no policy; `serve`, `dev` and the server on 4850 do.
- Not included: `require-trusted-types-for 'script'`. The shell renders Markdown and charts through `innerHTML`, so a Trusted Types policy with a sanitizer comes first.

## Start it with Orchestrator

```sh
app-core-cli startup enable    # the server starts with Orchestrator
app-core-cli startup disable   # it no longer does; a running server is not stopped
app-core-cli startup status    # the job, and what is outdated in it
```

- `enable` calls `orch ensure startup ...` (Orchestrator 2026.11.14-592 or later): safe to repeat, it prints `added`, `updated` or `unchanged`, and keeps any field of the job you edited by hand that it does not set. Same surface as `machine startup`.
- Nothing runs it for you, not even `update`: it changes what starts at login. It never runs `orch install`; it tells you to when Orchestrator itself may not start at login.
- A job that already starts the server (it uses the server's port file), such as the repository's `app-core-dev` (`npm run dev:all`), is the one used: its command, label and folder are kept, and only the missing settings are completed. Otherwise the job `app-core` (`app-core-cli serve`) is created. `--id <job-id>` picks one explicitly; several candidates without `--id` is an error that lists them.
- The settings: `--timeout 0` (Orchestrator's default of 300 s would stop the server after five minutes), one run at a time, and the portFile liveness: an automatic start is skipped while the recorded pid is alive. A manual `orch trigger` is not filtered; the port is then simply busy and `serve` exits with the listen error.
- `disable` never removes a job it did not create (command other than `app-core-cli serve`) unless `--id` names it. `enable --id` next to another job on the same port file prints a warning: two jobs would fight for the port.

## A server run by an Orchestrator job

- A job runs `app-core-cli serve --no-tray --restart-exit-code 75`: no tray icon (a job has no user to click it), and a restart exits with 75. The job restarts on 75 only (`--retry-on-exit-codes 75 --retry-delays 1`, not `--restart-on-exit`, which restarts after any exit and would bring back a server the user quit: Quit exits 0 and stays stopped).
- Not verified against a live Orchestrator job: only the server side (exit code, refusal of 0) is tested. `startup enable` does not write these flags yet.
- A server the user quit is never restarted by an agent: no `orch restart-job`, no `serve` started for the user's machine. Verify on your own instance (temp config dir, own port).

## Updates

Every `app-core-cli` invocation, including `serve`, schedules the background self-update check (`shared-updater`, `without-daemon`) unless `--no-update` or `APP_CORE_CLI_NO_UPDATE=1` is given. The server and frontend are part of the same package. A running `serve` restarts itself once the updater reports a successful install (it watches `update-state.json`, no polling; the console prints `<installed> is installed and this server runs <running>: restarting`), so it never keeps serving the new files over the old code; with `--no-update` it neither updates nor restarts, and a failed update restarts nothing (the shell says so). `app-core-cli update` still updates when you ask for it. A build from the repository (not a CalVer release) never updates.

### Update indicator and restart

- A running `serve` starts the updater again every 6 hours (the 30 minute cache of `shared-updater` makes a call that comes too soon a file read). No timer with `--no-update`.
- `GET /api/app-update` reads `update-state.json`, `update-cache.json` (in `APP_CORE_CLI_CONFIG_DIR`, else `~/.config/app-core-cli`) and the `package.json` of the installed package; no network. It answers `state`: `up-to-date`, `restart-needed` (installed differs from running), `update-failed` (`failure`: message, `step` is the updater's `phase` in `update-state.json`, when it recorded one; log file of the day), `update-available`, `applying`, `untracked` (see below) or `unknown` with a `reason` (a real problem: a missing or unreadable file). `canRestart` says whether the restart below is offered. The shell shows nothing for `up-to-date` and `untracked`.
- A run from sources (`dev:all`, `npm run dev`; `running` is `null`) reports on the app-core-cli installed on the machine, which updates itself: `installed` is the `package.json` of `APP_CORE_INSTALLED_CLI_DIR`, `latest` comes from `update-cache.json`. `dev:all` sets that variable to `<npm root -g>/@wadeck-app/app-core-cli` and logs `[dev-all] APP_CORE_INSTALLED_CLI_DIR=...`, or a WARNING saying why it is unset. Same updater dir as above.

  | State in a run from sources | When |
  | --- | --- |
  | `up-to-date` | installed equals latest, or the updater has written nothing yet |
  | `update-available` | latest is newer than installed (not merely different) |
  | `update-failed`, `applying` | as the updater recorded |
  | `untracked` | no `APP_CORE_INSTALLED_CLI_DIR` |
  | `unknown` | an unreadable file |

  Never `restart-needed`; `canRestart` is always false.
- The top bar shows the state (hidden when up to date) and polls every 5 minutes and on window focus.
- `POST /api/app-update/restart` needs the PIN (same rules as a `sensitive` module route, `pin.md`), answers 202, then runs the tray's Restart. The shell waits for the server to answer with the installed version and reloads. 409 `restart-unavailable` when the server is not started by `serve`.
- A restart (the tray's Restart, "Restart now" of the shell, the end of an update) stops this server, starts a new detached `serve` and exits 0. The new one writes what it prints to `<CLI config dir>/logs/restart.log` (the CLI config dir is `APP_CORE_CLI_CONFIG_DIR`, else `~/.config/app-core-cli`), and the old one prints `restart requested` first: a restarted serve that dies (port still bound, exception at start) leaves a trace. If the log cannot be opened the restart goes on and says why on stderr. The new serve is not a child of a supervisor that started the old one (an orchestrator job): it is not supervised.

### An update is refused unless the new server runs

The new version is installed into a staging folder first. The updater runs `cli version`, then starts `serve --port 0 --no-tray --no-update` of that version with a temp app-core config dir (copy of the `modules/*.json` registry entries only, no data) and the real home (HOME, USERPROFILE, APPDATA, XDG_*), so module backends reach their systems as they do in the running server (only the `cli version` step runs with a temp home) and requires, within 60 s:

- `/` is HTML, every same-origin script/link it references answers 200, `/build-info.json` parses;
- every module registered here is loaded in `/api/modules` (a module that also fails in the running server is excused; with no running server, any failed module refuses the update);
- each loaded module's `GET /api/modules/<id>/health` is ok, or, when it answers 404, its base pages resolve and their GET sources answer without a 5xx. A 5xx source or an `ok: false` `/health` refuses the update only if the running server answers the same URL healthily; if it fails there too it is a warning line in the output. With no running server to compare, it refuses and says so (format and rules: `app-core-sdk/docs/module-authoring.md`, "Update test").

The stage and its process tree are always stopped and the temp dir removed (retried for about 5 s; a folder still locked is removed by the next update check, which also sweeps `app-core-staged-health-*` folders of the temp dir older than 10 minutes, and reports one older than 24 h that it cannot remove). On refusal nothing is switched, the old version keeps running, and the message (step, module, last 40 lines of the staged server output) is in `<app-core-cli config dir>/logs/<date>.ndjson` and printed by `app-core-cli update`.
