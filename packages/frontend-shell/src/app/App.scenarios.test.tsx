import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { defineScenarios } from '@wadeck-app/app-core-sdk/scenarios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.js';

const settings = vi.hoisted(() => ({ abTests: false, scenarios: false, standalone: null as { moduleId: string } | null }));
vi.mock('./useShellSettings.js', () => ({ useShellSettings: () => settings }));

// The runner of the page shows what its fetcher answers.
vi.mock('@wadeck-app/dsl-renderer', async (importOriginal) => {
  const original = await importOriginal<typeof import('@wadeck-app/dsl-renderer')>();
  const { useFetcher: useFetcherInEffect } = await import('../http/fetcherContext.js');
  return {
    ...original,
    GenericPageRunner: () => {
      // The fetcher in effect for the page (the real one, or the one of a scenario): ModuleView hands it to the source type.
      const fetcher = useFetcherInEffect();
      const [text, setText] = React.useState('loading');
      React.useEffect(() => {
        void Promise.resolve(fetcher('GET /api/modules/m/items')).then((data) => setText(JSON.stringify(data)));
      }, [fetcher]);
      return <p>{text}</p>;
    },
  };
});

const importer = vi.hoisted(() => vi.fn());
vi.mock('../scenarios/session/loadScenarios.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../scenarios/session/loadScenarios.js')>()), importScenarioEntry: (url: string) => importer(url) }));

vi.mock('../modules/useModules.js', () => ({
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
  it('does not request the scenarios file nor show the scenario control in a production-like build without the flag', async () => {
    window.localStorage.setItem('scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(importer).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Scenarios' })).not.toBeInTheDocument();
  });

  it('with --scenarios: shows the scenario control in the top bar (no row in the A/B dock), and runs the page on the stored choice', async () => {
    settings.scenarios = true;
    window.localStorage.setItem('scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scenarios' })).toBeInTheDocument();
    expect(screen.queryByText('Scenario (/items)')).not.toBeInTheDocument();
  });

  it('in development: loads the scenarios without any flag', async () => {
    vi.stubEnv('MODE', 'development');
    window.localStorage.setItem('scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
  });

  it('the control of the top bar chooses the scenario, remembers it, and goes back to the real data', async () => {
    settings.scenarios = true;
    render(<App />);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Scenarios' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Two items/ }));
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(window.localStorage.getItem('scenario.m.items')).toBe('two-items');
    fireEvent.click(screen.getByRole('radio', { name: /Real data/ }));
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(window.localStorage.getItem('scenario.m.items')).toBe('real');
  });

  it('?scenario=<id> picks the scenario without any click, and remembers it', async () => {
    settings.scenarios = true;
    window.history.pushState({}, '', '/modules/m/items?scenario=two-items');
    render(<App />);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(window.localStorage.getItem('scenario.m.items')).toBe('two-items');
  });

  it('?scenario=<unknown> says which ids exist and keeps the real data', async () => {
    settings.scenarios = true;
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.history.pushState({}, '', '/modules/m/items?scenario=nope');
    render(<App />);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Available: real, two-items'));
  });

  it('the scenario control is always in the top bar while scenarios are on, with the number of scenarios of the page', async () => {
    settings.scenarios = true;
    render(<App />);
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scenarios' })).toBeInTheDocument();
    expect(screen.getByTestId('scenario-count')).toHaveTextContent('1');
  });

  it('shows 0 on a page without scenarios, the icon staying in the top bar', async () => {
    settings.scenarios = true;
    window.history.pushState({}, '', '/');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Scenarios' })).toBeInTheDocument();
    expect(screen.getByTestId('scenario-count')).toHaveTextContent('0');
  });

  it('while a scenario runs the flask is in the warning tone (the badge is not), no banner takes room in the page, and "Back to real data" returns to the real backend', async () => {
    settings.scenarios = true;
    window.localStorage.setItem('scenario.m.items', 'two-items');
    render(<App />);
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const count = screen.getByTestId('scenario-count');
    expect(count.className).not.toContain('warning');
    expect(count.parentElement?.querySelector('svg')?.getAttribute('class') ?? '').toContain('text-warning');
    fireEvent.click(screen.getByRole('button', { name: 'Scenarios' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Back to real data' }));
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(window.localStorage.getItem('scenario.m.items')).toBe('real');
  });
});
