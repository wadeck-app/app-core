# dev

Plain `.mjs` helpers of `scripts/dev-all.mjs` (it runs under node without a build); each has a `.d.mts` for the tests.

- `installedCli.mjs`: what dev:all tells the server about the app-core-cli installed on this machine.
- `restartPolicy.mjs`: when dev:all restarts a service whose port stopped answering.
- `watchExcludes.mjs`: the folders kept out of the server's `tsx watch`.
