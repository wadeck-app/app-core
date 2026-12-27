# dsl

What a module hands to the dsl layer of the shell: its views, its dsl-lib bundle and its A/B tests.

- `viewResolver.ts`: reads and parses the DSL views (YAML/JSON data) a module declares.
- `dslLib.ts`: serves a module's dsl-lib bundle and checks its `dslLib.shared` ranges against the shell's build (`./dslLib`).
- `abTestScan.ts`: scans the views of the installed modules for A/B tests and extension points (`GET /api/ab-tests`).
