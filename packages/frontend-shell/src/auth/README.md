# auth

The PIN of the shell: the dialogs that ask or choose it, the lock control of the top bar, the session token and the wait after wrong tries.

- `pinPrompt.ts`: bridge between the fetcher, which needs the PIN, and the dialog that asks it.
- `PinPromptHost.tsx`: the one dialog that asks or chooses the PIN, mounted once (`PinPromptHost.test.tsx`).
- `elevation.ts`: sends the PIN routes, typed outcomes (cancelled, unavailable) and the shared elevation (`elevation.test.ts`).
- `accessToken.ts`: the short-lived access token kept in `localStorage` (`accessToken.test.ts`).
- `pinStatus.ts`: what `GET /api/auth/status` says about the PIN, and the length rule text.
- `readJson.ts`: reads the JSON answer of a raw fetch; a refused one throws with the server's message (`readJson.test.ts`).
- `useLockCountdown.ts`: on-screen countdown of a PIN lock (`useLockCountdown.test.tsx`).
- `LockControl.tsx`: top bar lock button (enter PIN, or "Sudo" badge to leave) (`LockControl.test.tsx`).
- `PinMenu.tsx`, `PinMenuContent.tsx`: top bar entry to choose or change the PIN (`PinMenu.test.tsx`).
- `ChangePinForm.tsx`: current PIN, new PIN, confirmation.
- `PinField.tsx`: masked PIN input of the design system, read-only while busy; holds `submitBlockedReason` (`PinField.test.tsx`, `submitBlockedReason.test.ts`).
- `ResetHint.tsx`: the minimum length and how to reset by hand, read when a dialog opens (`ResetHint.test.tsx`).
- `HintBlock.tsx`: small muted block under a form that holds that hint.
