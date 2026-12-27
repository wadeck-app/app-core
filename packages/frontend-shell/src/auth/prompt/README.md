# auth/prompt

The PIN dialog and its parts.

- `PinPromptHost.tsx`: the one dialog that asks or chooses the PIN, mounted once (`PinPromptHost.test.tsx`).
- `PinField.tsx`: masked PIN input of the design system, read-only while busy; holds `submitBlockedReason` (`PinField.test.tsx`, `submitBlockedReason.test.ts`).
- `ResetHint.tsx`: the minimum length and how to reset by hand, read when a dialog opens (`ResetHint.test.tsx`).
- `HintBlock.tsx`: small muted block under a form that holds that hint.
- `useLockCountdown.ts`: on-screen countdown of a PIN lock (`useLockCountdown.test.tsx`).
