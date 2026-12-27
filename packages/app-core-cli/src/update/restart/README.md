# restart

Restart of the running server once an update is staged.

- `restartOnUpdate.ts`: watches for the update and triggers the restart (`restartOnUpdate.test.ts`).
- `restartOnce.ts`: makes the restart happen once, with the exit code that asks for it (`restartOnce.test.ts`).
- `restartSpawn.ts`: starts the next serve process (`restartSpawn.test.ts`).
