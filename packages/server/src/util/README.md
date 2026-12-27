# util

Tiny helpers shared by the whole server, with no domain knowledge. Every other folder may import from here; this folder imports from none.

- `errors.ts`: `getErrorMessage` (exported as `./errors`).
- `isRecord.ts`: type guard for a JSON-like object.
- `pathHint.ts`: turns a Git Bash path into the Windows path for messages.
- `hookTimeout.ts`: `runWithTimeout` and the hook time limit (`APP_CORE_HOOK_TIMEOUT_MS`).
