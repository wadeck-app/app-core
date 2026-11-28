import React, { useEffect, useMemo, useState } from 'react';
import { compileRoutes, REAL_SCENARIO_ID, type ScenarioDefinition } from '@wadeck-app/app-core-sdk/scenarios';
import { useAbTest, useRegisterAbTests } from '@wadeck-app/dsl-ui';
import { FetcherContext } from '../fetcherContext.js';
import { fetcher as realFetcher } from '../fetcher.js';
import { importScenarioEntry, loadScenarios, type ScenarioImporter } from './loadScenarios.js';
import { setActiveScenarioFetcher } from './activeScenario.js';
import { installScenarioFetch } from './scenarioFetch.js';
import { createScenarioFetcher } from './scenarioFetcher.js';

export interface ScenarioHostProps {
  moduleId: string;
  // Where the browser file of the module's scenarios is served from (`scenariosUrl` of the module).
  scenariosUrl: string;
  // The address of the page in its module ("/candidacies", "/" for the home): what `pages` of a scenario names.
  pagePath: string;
  // Replaced in tests.
  importer?: ScenarioImporter;
  children: React.ReactNode;
}

type Loaded = { state: 'loading' } | { state: 'failed'; message: string } | { state: 'ready'; scenarios: readonly ScenarioDefinition[] };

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

// The page of a module that ships scenarios (mock backends running in the browser, see @wadeck-app/app-core-sdk/scenarios): it loads them, puts a
// "Scenario" row in the A/B dock, and, when one is chosen, runs the page against its in-memory routes instead of the real backend. Mounted by
// ModulePage only in development or with `--scenarios`; elsewhere the entry file is never requested.
export function ScenarioHost({ moduleId, scenariosUrl, pagePath, importer = importScenarioEntry, children }: ScenarioHostProps): React.ReactElement {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    loadScenarios(moduleId, scenariosUrl, importer).then(
      (scenarios) => !cancelled && setLoaded({ state: 'ready', scenarios }),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[app-core] ${message}`);
        if (!cancelled) {
          setLoaded({ state: 'failed', message });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [moduleId, scenariosUrl, importer]);

  // Until the scenarios are known the page is held back: a stored choice must not let it ask the real backend first.
  if (loaded.state === 'loading') {
    return <p className="p-2 text-xs text-muted">Loading the scenarios of {moduleId}...</p>;
  }
  if (loaded.state === 'failed') {
    return (
      <>
        <p role="alert" className="mb-2 rounded border border-danger bg-surface px-3 py-2 text-xs text-danger">
          {loaded.message}
        </p>
        {children}
      </>
    );
  }
  const forPage = loaded.scenarios.filter((scenario) => scenario.pages === undefined || scenario.pages.includes(pagePath));
  if (forPage.length === 0) {
    return <>{children}</>;
  }
  return (
    <ScenarioSession moduleId={moduleId} pagePath={pagePath} scenarios={forPage}>
      {children}
    </ScenarioSession>
  );
}

function ScenarioSession({ moduleId, pagePath, scenarios, children }: { moduleId: string; pagePath: string; scenarios: readonly ScenarioDefinition[]; children: React.ReactNode }): React.ReactElement {
  const options = useMemo(() => {
    const entries: Record<string, { label: string; hint: string }> = { [REAL_SCENARIO_ID]: { label: 'Real data', hint: 'The page talks to the real backend, as in production.' } };
    for (const scenario of scenarios) {
      entries[scenario.id] = { label: scenario.label, hint: scenario.hint ?? `The page runs on the mock data of "${scenario.label}": nothing is sent to the real backend.` };
    }
    return entries;
  }, [scenarios]);
  const test = useAbTest<string>({ id: `scenario.${moduleId}.${pageSlug(pagePath)}`, label: `Scenario (${pagePath})`, initial: REAL_SCENARIO_ID, options });
  useRegisterAbTests([test]);
  const [round, setRound] = useState(0);
  const chosen = scenarios.find((scenario) => scenario.id === test.value);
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
      <div role="status" className="mb-2 flex items-center gap-2 rounded border border-warning bg-surface px-3 py-1 text-xs text-content">
        <span className="font-semibold">Scenario: {chosen.label}</span>
        <span className="text-muted">mock data, nothing reaches the real backend</span>
        <button type="button" className="ml-auto rounded border border-border px-2 py-0.5 hover:bg-bg-secondary" onClick={() => setRound((n) => n + 1)}>
          Reset
        </button>
      </div>
      {ready === active ? <React.Fragment key={`${chosen.id}:${round}`}>{children}</React.Fragment> : null}
    </FetcherContext.Provider>
  );
}
