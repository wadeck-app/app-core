# http

How the shell talks to app-core: one fetcher, its retry and CSRF handling, the "server unreachable" state and polling.

- `fetcher.ts`, `fetcherContext.tsx`: the PIN-aware fetcher every request goes through, and its React context.
- `fetchRetry.ts`: retry budget while app-core restarts (`fetchRetry.test.ts`).
- `serverLink.ts`, `ServerLinkNotice.tsx`: reachable / reconnecting / down state, and the notice that shows it.
- `moduleBuild.ts`: the module build sent with writes; an answer with another one refetches the module list.
- `csrf.ts`: CSRF token of the modules that declare `csrf` in their manifest.
- `errors.ts`: error messages (unreachable server, `getErrorMessage`).
- `clientReport.ts`: reports a shell-side failure to the server log (`POST /api/client-log`).
- `usePolling.ts`: polling with backoff, slow when the tab is not focused.
