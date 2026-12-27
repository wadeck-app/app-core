# auth/session

The PIN session: token, elevation and status. No UI.

- `pinPrompt.ts`: bridge between the fetcher, which needs the PIN, and the dialog that asks it.
- `elevation.ts`: sends the PIN routes, typed outcomes (cancelled, unavailable) and the shared elevation (`elevation.test.ts`).
- `accessToken.ts`: the short-lived access token kept in `localStorage` (`accessToken.test.ts`).
- `pinStatus.ts`: what `GET /api/auth/status` says about the PIN, and the length rule text.
- `readJson.ts`: reads the JSON answer of a raw fetch; a refused one throws with the server's message (`readJson.test.ts`).
