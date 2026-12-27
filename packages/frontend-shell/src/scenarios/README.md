# scenarios

Scenarios of a page: a module ships fake backends for its pages, and the user picks one (or the real backend) in the top bar. Loaded only in development or with `--scenarios`.

- `ScenariosEnabled.tsx`: whether scenarios are loaded at all.
- `loadScenarios.ts`: imports a module's scenario entry file; every failure names the module and the address (`loadScenarios.test.ts`).
- `ScenarioHost.tsx`: loads the scenarios of a module page and wraps it (`ScenarioHost.test.tsx`).
- `ScenarioSession.tsx`: the choice for a page (dock row, `?scenario=<id>`), and the fetcher that results.
- `scenarioFetcher.ts`: answers a request from the scenario's routes; the message of a request no route answers (`scenarioFetcher.test.ts`).
- `scenarioFetch.ts`: the same for the plain `fetch` of module components, limited to the module's own API (`scenarioFetch.test.ts`).
- `activeScenario.ts`: the scenario fetcher in effect, read by `host/sharedGlobals.ts`.
- `scenarioPanel.ts`: what the controls show for the page on screen, published by the session.
- `ScenarioControls.tsx`: the flask control of the top bar.
- `ScenarioIcon.tsx`: the flask and its badge with the number of scenarios.
- `ScenarioChoices.tsx`: the list, one line per scenario, and the reset.
