# auth

The PIN and what depends on it: who may call a `sensitive` route, and who may register a module.

- `pin.ts`: the PIN (scrypt hash in `auth.json`), set by the CLI or the dashboard (`./auth/pin`).
- `tokens.ts`: access token (JWT) and refresh session (`./auth/tokens`).
- `lockout.ts`: brakes the guessing of the PIN, in memory.
- `guard.ts`: what a `sensitive` route needs before its handler runs.
- `registerGuard.ts`: the machine-token check on register, update and unregister (`warn` or `enforce`).
- `routes.ts`: the `/api/auth` routes.
- `fileLock.ts`: cross-process lock for a read-change-write of `auth-sessions.json`.
- `atomicWrite.ts`: writes a file so a reader never sees half of it.
