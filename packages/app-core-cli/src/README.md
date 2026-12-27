# src

Sources of `app-core-cli`. Cross-folder imports use `#<folder>/*.js` (package `imports`), never `../../`.

- `cli.ts`: command dispatch (bundled to `dist/cli.bundle.js`); `cliVersion.ts`: the version define; `updater-entry.ts`: the background updater (bundled to `dist/app-core-cli-updater.cjs`); `semver.d.ts`: ambient typing.
- `common/`: helpers shared by commands.
- `providers/`: `--link` providers and their keys.
- `check/`: the `check` command (`views/`, `dsl/`, `rules/`).
- `package/`: the `package` command.
- `dev/`: the `dev` command.
- `serve/`: `serve` and standalone applications.
- `install/`: `install-local`, `init`, `pin`, login startup.
- `update/`: background and periodic update (`restart/`).
- `help/`: `help` texts.
- `tray/`: the tray icon.
- `test-helpers/`: helpers of the tests.
