# scenarios/session

Loading and running the scenarios of a page.

- `ScenariosEnabled.tsx`: whether scenarios are loaded at all.
- `loadScenarios.ts`: imports a module's scenario entry file; every failure names the module and the address (`loadScenarios.test.ts`).
- `ScenarioHost.tsx`: loads the scenarios of a module page and wraps it (`ScenarioHost.test.tsx`).
- `ScenarioSession.tsx`: the choice for a page (dock row, `?scenario=<id>`), and the fetcher that results.
