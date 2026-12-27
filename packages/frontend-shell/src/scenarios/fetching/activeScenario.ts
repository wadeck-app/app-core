import type { Fetcher } from '@wadeck-app/app-core-sdk/host-types';

// The fetcher of the scenario the page in view runs on, or undefined while it runs on the real backend. Set by ScenarioSession while a scenario
// is chosen. The views of the page get it through FetcherContext; the components of a module (dsl-lib), which reach the shell through
// `appFetcher` and `elevate` of `@wadeck-app/app-core-sdk/shell`, get it from here (see sharedGlobals.ts).
let active: Fetcher | undefined;

export function setActiveScenarioFetcher(fetcher: Fetcher | undefined): void {
  active = fetcher;
}

export function getActiveScenarioFetcher(): Fetcher | undefined {
  return active;
}
