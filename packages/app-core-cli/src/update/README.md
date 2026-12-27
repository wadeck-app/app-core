# update

How the CLI keeps itself and its server current. Imports nothing from the other folders of `src`.

- `backgroundUpdate.ts`: whether this invocation schedules the background update check (`backgroundUpdate.test.ts`).
- `periodicUpdate.ts`: restarts the updater every 6 hours for a long-lived server (`periodicUpdate.test.ts`).
- `stagedHealth.ts`: health check of a staged version before it is accepted; bundled into the updater (`stagedHealth.test.ts`, `stagedHealth.integration.test.ts`, which runs `dist/cli.js`).
- `restart/`: restarting the running server on the new version.
