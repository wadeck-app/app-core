# tray

The tray icon that lives and dies with an app-core server (see `docs/tray.md`). Copy of the orchestrator's tray; fix it there too.

- `trayCommand.ts`: wires the companion to the browser, npm and the updater for `serve` and `tray`.
- `trayCompanion.ts`: opens the server, shows the version, updates it.
- `trayMenu.ts`: the menu as a pure function of the state.
- `trayProcess.ts`: the pipe protocol with the Go binary (`tray.test.ts`).
- `trayBinary.ts`: locates the binary of this install and copies it out of node_modules.
- `trayIcons.ts`: generated icons (`npm run gen-tray-icons`).
- `buildInfo.ts`: what the tray says about its build (`buildInfo.test.ts`).
