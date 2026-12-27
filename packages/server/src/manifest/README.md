# manifest

The manifest of a module and everything checked against it: schema, contributions, slot names, ids and load order. Pure code (no disk, no http); the CLI and the SDK import it too.

- `manifest.ts`: the zod schema and types of a module manifest (exported as `./manifest`).
- `contributions.ts`: validates the contributions and `requires` of a module against its providers (`./contributions`).
- `slotIds.ts`: the slots of the shell and the `<providerId>:<local>` naming (`./slotIds`).
- `moduleId.ts`: the pattern a module id must match (`./moduleId`).
- `indicator.ts`: the words (tones, icons, event) of a menu or tab indicator; the shell keeps a copy, a test keeps them equal (`./indicator`).
- `loadOrder.ts`: orders modules so a required one loads first, and reports cycles.
- `semver.d.ts`: ambient types for `semver`, used by `contributions.ts`.
