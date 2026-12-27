import { render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { defineScenarios } from '@wadeck-app/app-core-sdk/scenarios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModulePage } from './ModulePage.js';
import { ScenariosEnabledContext } from '../scenarios/session/ScenariosEnabled.js';
import type { LoadedModuleSummary } from './types.js';

import { useFetcher as useFetcherInEffect } from '../http/fetcherContext.js';

// The page runner of the test asks the fetcher it was given what the list is: the real one or the one of a scenario.
vi.mock('@wadeck-app/dsl-renderer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@wadeck-app/dsl-renderer')>()),
  GenericPageRunner: () => {
    // The fetcher in effect for the page (the real one, or the one of a scenario): ModuleView hands it to the source type.
    const fetcher = useFetcherInEffect();
    const [text, setText] = React.useState('loading');
    React.useEffect(() => {
      void Promise.resolve(fetcher('GET /api/modules/m/items')).then((data) => setText(JSON.stringify(data)));
    }, [fetcher]);
    return <p>{text}</p>;
  },
}));

const importer = vi.fn(async () => ({
  default: defineScenarios([{ id: 'two-items', label: 'Two items', pages: ['/items'], create: () => ({ routes: { 'GET /api/modules/m/items': () => ({ body: ['a', 'b'] }) } }) }]),
}));
vi.mock('../scenarios/session/loadScenarios.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../scenarios/session/loadScenarios.js')>()), importScenarioEntry: (url: string) => importer(url) }));

const page = { kind: 'page', slot: 'nav', label: 'Items', path: '/items', view: {}, rawYaml: 'x' };
const withScenarios: LoadedModuleSummary[] = [{ id: 'm', version: '1.0.0', extensionPoints: [page], scenariosUrl: '/api/modules/m/_lib/scenarios.mjs?v=1' }];
const without: LoadedModuleSummary[] = [{ id: 'm', version: '1.0.0', extensionPoints: [page] }];

function renderPage(modules: LoadedModuleSummary[], enabled: boolean) {
  return render(
    <MemoryRouter>
      <ScenariosEnabledContext.Provider value={enabled}>
        <ModulePage modules={modules} target={{ moduleId: 'm', path: '/items' }} />
      </ScenariosEnabledContext.Provider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  importer.mockClear();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(['real']), { status: 200 }));
});
afterEach(() => vi.restoreAllMocks());

describe('a page of a module that ships scenarios', () => {
  it('runs on the scenario chosen with the scenario control when scenarios are enabled', async () => {
    window.localStorage.setItem('scenario.m.items', 'two-items');
    renderPage(withScenarios, true);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(importer).toHaveBeenCalledWith('/api/modules/m/_lib/scenarios.mjs?v=1');
  });

  it('never requests the scenarios file, and ignores a stored choice, when they are not enabled', async () => {
    window.localStorage.setItem('scenario.m.items', 'two-items');
    renderPage(withScenarios, false);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(importer).not.toHaveBeenCalled();
  });

  it('is untouched for a module without scenarios, enabled or not', async () => {
    renderPage(without, true);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(importer).not.toHaveBeenCalled();
  });
});
