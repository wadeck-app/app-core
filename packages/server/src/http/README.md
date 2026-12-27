# http

Plumbing that applies to requests in general, whatever the route. Depends on `util/` and `config/` only.

- `requestGuard.ts`: refuses a foreign Host, Origin or `Sec-Fetch-Site` on mutating requests.
- `requestJitter.ts`: the small random wait before every backend request (`APP_CORE_REQUEST_JITTER_MAX_MS`).
- `conditionalGet.ts`: ETag and 304 answers for the routes of the modules.
- `etagCore.ts`: the Node-free part of conditional GET (the SDK entry imports it, so no Node builtin).
- `csp.ts`: the Content-Security-Policy of every HTML response.
- `clientLog.ts`: the route where the shell reports its own failures, written to the server log.
