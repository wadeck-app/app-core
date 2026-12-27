import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { compileRoutes, REAL_SCENARIO_ID, type ScenarioDefinition } from '@wadeck-app/app-core-sdk/scenarios';
import { FetcherContext } from '#src/http/fetcherContext.js';
import { fetcher as realFetcher } from '#src/http/fetcher.js';
import { setActiveScenarioFetcher } from '../fetching/activeScenario.js';
import { installScenarioFetch } from '../fetching/scenarioFetch.js';
import { createScenarioFetcher } from '../fetching/scenarioFetcher.js';
import { publishScenarioPanel } from '../controls/scenarioPanel.js';

// "/" -> "home", "/candidacies/:id" -> "candidacies-id": a stable word for the id of the dock row (and so of what the browser remembers).
export function pageSlug(pagePath: string): string {
  const slug = pagePath
    .split('/')
    .filter((segment) => segment !== '')
    .map((segment) => segment.replace(/^:/, ''))
    .join('-')
    .replace(/[^a-zA-Z0-9-]/g, '-');
  return slug === '' ? 'home' : slug;
}

function readChoice(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? REAL_SCENARIO_ID;
  } catch {
    return REAL_SCENARIO_ID;
  }
}

// `?scenario=<id>` on the address of the page picks the scenario (an agent or a link needs no click); "real" is the real backend. An id the page
// does not have is said loudly with the ids it has, and the stored choice stays.
export const SCENARIO_URL_PARAM = 'scenario';

function choiceFromAddress(scenarios: readonly ScenarioDefinition[]): string | undefined {
  const wanted = new URLSearchParams(window.location.search).get(SCENARIO_URL_PARAM);
  if (wanted === null) {
    return undefined;
  }
  if (wanted === REAL_SCENARIO_ID || scenarios.some((scenario) => scenario.id === wanted)) {
    return wanted;
  }
  console.error(`[app-core] ?${SCENARIO_URL_PARAM}=${wanted}: this page has no such scenario. Available: ${[REAL_SCENARIO_ID, ...scenarios.map((scenario) => scenario.id)].join(', ')}.`);
  return undefined;
}

function writeChoice(key: string, id: string): void {
  try {
    window.localStorage.setItem(key, id);
  } catch (err) {
    console.warn(`[app-core] the scenario choice cannot be kept in this browser: ${String(err)}`);
  }
}

export function ScenarioSession({ moduleId, pagePath, scenarios, children }: { moduleId: string; pagePath: string; scenarios: readonly ScenarioDefinition[]; children: React.ReactNode }): React.ReactElement {
  // The choice is kept in this browser, per page; the scenario control of the top bar reads and changes it through the published panel.
  const storageKey = `scenario.${moduleId}.${pageSlug(pagePath)}`;
  const [chosenId, setChosenId] = useState<string>(() => {
    const fromAddress = choiceFromAddress(scenarios);
    if (fromAddress === undefined) {
      return readChoice(storageKey);
    }
    writeChoice(storageKey, fromAddress);
    return fromAddress;
  });
  const choose = useCallback(
    (id: string) => {
      setChosenId(id);
      writeChoice(storageKey, id);
    },
    [storageKey],
  );
  const [round, setRound] = useState(0);
  // A stored id of a scenario the module no longer has just means "real data".
  const chosen = scenarios.find((scenario) => scenario.id === chosenId);
  const reset = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    publishScenarioPanel({
      moduleId,
      pagePath,
      choices: scenarios.map((scenario) => ({ id: scenario.id, label: scenario.label, hint: scenario.hint ?? `The page runs on the mock data of "${scenario.label}": nothing is sent to the real backend.` })),
      chosen: chosen === undefined ? REAL_SCENARIO_ID : chosen.id,
      choose,
      reset,
    });
    return () => publishScenarioPanel(undefined);
  }, [moduleId, pagePath, scenarios, chosen, choose, reset]);
  // A new instance each time the scenario is picked or reset: its in-memory data starts again.
  const active = useMemo(() => {
    if (chosen === undefined) {
      return undefined;
    }
    void round;
    const options = { label: chosen.label, routes: compileRoutes(chosen.create().routes) };
    return { options, fetcher: createScenarioFetcher(options) };
  }, [chosen, round]);
  // The components of the module reach the shell through the SDK: they follow the choice (see sharedGlobals.ts). Cleared when the page goes.
  // The plain `fetch` of a component, to a route of this module, is answered by the scenario too (see scenarioFetch.ts). It is installed in an
  // effect, and the effects of the children run before this one: the page is rendered only once it is in place (`ready`), or a component that
  // fetches when it mounts would reach the real backend first.
  const [ready, setReady] = useState<typeof active>(undefined);
  useEffect(() => {
    if (active === undefined) {
      return undefined;
    }
    setActiveScenarioFetcher(active.fetcher);
    const restoreFetch = installScenarioFetch({ moduleId, ...active.options });
    setReady(active);
    return () => {
      setReady(undefined);
      setActiveScenarioFetcher(undefined);
      restoreFetch();
    };
  }, [active, moduleId]);
  if (chosen === undefined || active === undefined) {
    return <FetcherContext.Provider value={realFetcher}>{children}</FetcherContext.Provider>;
  }
  return (
    <FetcherContext.Provider value={active.fetcher}>
      {ready === active ? <React.Fragment key={`${chosen.id}:${round}`}>{children}</React.Fragment> : null}
    </FetcherContext.Provider>
  );
}
