# front

Stable public address of `dev:all`: `scripts/front/front.mjs` listens on 4850 and forwards to the app server (`tsx watch`) on an internal port (4851, `APP_CORE_UPSTREAM_PORT`). A server restart is a wait, not an error. Vite keeps proxying to 4850.

| Case | Behaviour |
| --- | --- |
| Upstream refuses the connection | Request held, retried every 100 ms for 15 s, body untouched (nothing was sent). Then `503` JSON `{ error, reason }` saying app-core is restarting, marked `x-app-core-unavailable` so the shell retries it. |
| Upstream reset after receiving the request | `GET`/`HEAD`/`OPTIONS`: sent again (until the 15 s are over). Other methods: `502` JSON, never replayed (a write may have been applied). |
| SSE, upstream drops | Client stream is ended, not cut: `EventSource` reconnects and that request is held. |
| WebSocket upgrade | Raw tunnel; held while the upstream refuses (then `503` on the socket); closed both ways when either side drops. An open socket is not kept across a restart. |

The front logs one line when an outage starts and one when the server answers again.

Port file: the server publishes its own (internal) port in `server.port.json`, so a client that resolves the port from that file reaches the server directly, without the front. Clients using `APP_CORE_PORT` unset and no file use 4850.

Not covered: `app-core-cli serve` (no front; its default behaviour is unchanged).

Tests: `npm run test:front` (real sockets on port 0).
