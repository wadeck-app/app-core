# install

Putting a module or the CLI itself on this machine. Depends on `providers/` and `package/`.

- `installLocal.ts`: `install-local`, packages a module and registers it with app-core (`installLocal.test.ts`).
- `installWatch.ts`: `install-local --watch`, the source watcher of `dev` plus taking the id back (`installLocal.test.ts`).
- `init.ts`: `init`, writes the smallest module that passes `check` (`init.test.ts`).
- `pin.ts`: `pin set` and `pin status` (`pin.test.ts`, doc: `docs/pin.md`).
- `startup.ts`: enables, disables and reports the login startup of the server, through the orchestrator (`startup.test.ts`).
