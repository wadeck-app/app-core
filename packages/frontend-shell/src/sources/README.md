# sources

The source types the shell gives to the pages it renders (where a view reads its data).

- `httpSourceType.ts`: re-exports `createHttpSourceType` from the SDK (`host-types`) (`httpSource.runner.test.tsx`).
- `sseSourceType.ts`: re-exports `createSseSourceType` from the SDK (tests: `app-core-sdk/src/hostTypes/sseSourceType.test.ts`).
- `shellSourceType.ts`: the `shell` source type, for the pages of the app itself (Modules, A/B tests): reads what the shell holds in memory, not a route (`shellSourceType.test.tsx`).
