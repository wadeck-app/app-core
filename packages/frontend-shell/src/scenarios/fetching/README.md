# scenarios/fetching

Answering requests from a scenario.

- `scenarioFetcher.ts`: answers a request from the scenario's routes; the message of a request no route answers (`scenarioFetcher.test.ts`).
- `scenarioFetch.ts`: the same for the plain `fetch` of module components, limited to the module's own API (`scenarioFetch.test.ts`).
- `activeScenario.ts`: the scenario fetcher in effect, read by `host/sharedGlobals.ts`.
