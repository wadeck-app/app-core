# alerts

The floating alerts: what a module pushes (SDK `pushAlert`), the stack that shows them in a corner, and what the user closed.

- `alert.ts`: the words of an alert (tones, actions, checks); a copy of the SDK's `alertSpec.ts`, kept equal by a test (`alert.test.ts`).
- `alertBus.ts`: the window is the bus; `useAlerts` reads what modules pushed, `closeAlert` ends one.
- `alertOrder.ts`: where the stack sits, how many notices show before "+N more", and the order drawn (`alertOrder.test.ts`).
- `closedAlerts.ts`: ids of closed alerts kept in `sessionStorage` so a repeated push does not bring them back (`closedAlerts.test.ts`).
- `AlertStack.tsx`: the stack itself; publishes its height on `<html>` so the page keeps room at its bottom (`AlertStack.test.tsx`, `alertStackRoom.test.ts`).
- `AlertNotice.tsx`: one notice (dsl-ui's `AlertCard` plus the live-region role and the actions).
- `ActionLink.tsx`: a link action as a real anchor, through the router for a path of the app.
