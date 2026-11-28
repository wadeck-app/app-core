import { render, screen } from '@testing-library/react';
import React from 'react';
import { defineScenarios } from '@wadeck-app/app-core-sdk/scenarios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.js';

const settings = vi.hoisted(() => ({ abTests: false, scenarios: false, standalone: null as { moduleId: string } | null }));
vi.mock('./useShellSettings.js', () => ({ useShellSettings: () => settings }));

// The runner of the page shows what its fetcher answers.
vi.mock('@wadeck-app/dsl-renderer', async (importOriginal) => {
  const original = await importOriginal<typeof import('@wadeck-app/dsl-renderer')>();
  return {
    ...original,
    GenericPageRunner: ({ fetcher }: { fetcher: (url: string) => Promise<unknown> }) => {
      const [text, setText] = React.useState('loading');
      React.useEffect(() => {
        void Promise.resolve(fetcher('GET /api/modules/m/items')).then((data) => setText(JSON.stringify(data)));
      }, [fetcher]);
      return <p>{text}</p>;
    },
  };
});

const importer = vi.hoisted(() => vi.fn());
vi.mock('./scenarios/loadScenarios.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('./scenarios/loadScenarios.js')>()), importScenarioEntry: (url: string) => importer(url) }));

vi.mock('./useModules.js', () => ({
  useModules: () => ({
    error: undefined,
    data: {
      modules: [{ id: 'm', version: '1.0.0', scenariosUrl: '/api/modules/m/_lib/scenarios.mjs?v=1', extensionPoints: [{ kind: 'page', slot: 'nav', label: 'Items', path: '/items', view: {}, rawYaml: 'x' }] }],
    },
  }),
}));

beforeEach(() => {
  settings.abTests = false;
  settings.scenarios = false;
  window.localStorage.clear();
  importer.mockReset();
  importer.mockResolvedValue({
    default: defineScenarios([{ id: 'two-items', label: 'Two items', pages: ['/items'], create: () => ({ routes: { 'GET /api/modules/m/items': () => ({ body: ['a', 'b'] }) } }) }]),
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(['real']), { status: 200 }));
  window.history.pushState({}, '', '/modules/m/items');
});
afterEach(() => {
  window.history.pushState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// Tests run in mode "test", which is not development: scenarios are on only when the server was started with --scenarios.
describe('App: scenarios of the modules', () => {
  it('does not request the scenarios file nor show the dock in a production-like build without the flag', async () => {
    window.localStorage.setItem('ab.scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(importer).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ab-dock')).not.toBeInTheDocument();
  });

  it('with --scenarios: shows the dock with the Scenario row, and runs the page on the stored choice', async () => {
    settings.scenarios = true;
    window.localStorage.setItem('ab.scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(screen.getByTestId('ab-dock')).toBeInTheDocument();
    expect(screen.getByText('Scenario (/items)')).toBeInTheDocument();
  });

  it('in development: loads the scenarios without any flag', async () => {
    vi.stubEnv('MODE', 'development');
    window.localStorage.setItem('ab.scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
  });
});
