import React, { useEffect, useState } from 'react';
import { type ScenarioDefinition } from '@wadeck-app/app-core-sdk/scenarios';
import { importScenarioEntry, loadScenarios, type ScenarioImporter } from './loadScenarios.js';
import { getErrorMessage } from '#src/http/errors.js';
import { ScenarioSession } from './ScenarioSession.js';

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

// The page of a module that ships scenarios (mock backends running in the browser, see @wadeck-app/app-core-sdk/scenarios): it loads them, publishes
// its choices to the scenario control of the top bar, and, when one is chosen, runs the page against its in-memory routes instead of the real backend. Mounted by
// ModulePage only in development or with `--scenarios`; elsewhere the entry file is never requested.
export function ScenarioHost({ moduleId, scenariosUrl, pagePath, importer = importScenarioEntry, children }: ScenarioHostProps): React.ReactElement {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    let cancelled = false;
    setLoaded({ state: 'loading' });
    loadScenarios(moduleId, scenariosUrl, importer).then(
      (scenarios) => !cancelled && setLoaded({ state: 'ready', scenarios }),
      (err: unknown) => {
        const message = getErrorMessage(err);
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

