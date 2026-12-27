# test

Tests of the server, run by `vitest run` (config in `../vitest.config.ts`). Most are integration tests: they build a server with `buildServer` and cross several `src/` folders, so they stay here rather than next to one file.

- `*.test.ts`: one subject per file, named after it.
- `fixture*.ts`, `moduleFactory.ts`: helpers that write module folders and manifests into a temp dir.
