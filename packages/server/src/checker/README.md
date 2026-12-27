# checker

What the CLI checked in a module before it was registered. Pure code; the CLI imports it too.

- `checkerGate.ts`: the minimum CLI version the shell accepts (`MIN_CHECKER_CLI`) and the refusal of a manifest checked by an older one.
- `ratchet.ts`: the table of ratcheted layer rules (baseline per module, end date) and the check of a `ratcheted` record (`./ratchet`).
