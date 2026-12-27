# serve

The app-core server run by the CLI, whole or as one module's standalone application.

- `serve.ts`: `serve`, runs the server with the bundled frontend (`serve.test.ts`).
- `standalone.ts`: `serve --module`, the registry and config dir of an application made of one module and what it requires (`standalone.test.ts`).
- `shellPreflight.ts`: asks a running app-core whether its shell provides the shared versions a module was built for; used by `check` and `package` (`shellPreflight.test.ts`).
- `sensitiveRoutes.integration.test.ts`: runs `dist/cli.js` against a module with sensitive routes.
