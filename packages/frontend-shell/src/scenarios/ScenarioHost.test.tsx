import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineScenarios } from '@wadeck-app/app-core-sdk/scenarios';
import { useFetcher } from '../fetcherContext.js';
import { ScenarioHost } from './ScenarioHost.js';

// The page of the test asks its fetcher what the list is, and shows it: the real fetcher or the one of the chosen scenario.
function Page(): React.ReactElement {
  const fetcher = useFetcher();
  const [text, setText] = React.useState('loading');
  React.useEffect(() => {
    void Promise.resolve(fetcher('GET /api/modules/m/items')).then(
      (data) => setText(JSON.stringify(data)),
      (err: Error) => setText(`failed: ${err.message}`),
    );
  }, [fetcher]);
  return <p>{text}</p>;
}

const scenarios = defineScenarios([
  { id: 'two-items', label: 'Two items', pages: ['/items'], create: () => ({ routes: { 'GET /api/modules/m/items': () => ({ body: ['a', 'b'] }) } }) },
  { id: 'other-page', label: 'Elsewhere', pages: ['/other'], create: () => ({ routes: {} }) },
]);
const importer = async () => ({ default: scenarios });

function renderHost(over: Partial<React.ComponentProps<typeof ScenarioHost>> = {}) {
  return render(
    <ScenarioHost moduleId="m" scenariosUrl="/api/modules/m/_lib/scenarios.mjs?v=1" pagePath="/items" importer={importer} {...over}>
      <Page />
    </ScenarioHost>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(['real']), { status: 200 }));
});
afterEach(() => vi.restoreAllMocks());

describe('ScenarioHost', () => {
  it('renders the page with the real backend while no scenario is chosen', async () => {
    renderHost();
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
  });

  it('runs the page against the scenario chosen in the dock (stored as ab.scenario.<module>.<page>), and says so', async () => {
    window.localStorage.setItem('ab.scenario.m.items', 'two-items');
    renderHost();
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Scenario: Two items');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('does not touch a page none of the scenarios applies to', async () => {
    renderHost({ pagePath: '/nowhere' });
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the error and still renders the page with the real backend when the scenarios cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderHost({
      importer: async () => {
        throw new Error('boom');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
  });

  it('starts the data of the scenario again on Reset (a fresh instance), the page asks again', async () => {
    window.localStorage.setItem('ab.scenario.m.items', 'counting');
    let created = 0;
    const counting = defineScenarios([{ id: 'counting', label: 'Counting', create: () => ((created += 1), { routes: { 'GET /api/modules/m/items': () => ({ body: [`instance ${created}`] }) } }) }]);
    renderHost({ importer: async () => ({ default: counting }) });
    expect(await screen.findByText('["instance 1"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(await screen.findByText('["instance 2"]')).toBeInTheDocument();
  });

  it('holds the page back until the scenarios are known, so it never asks the real backend first', async () => {
    window.localStorage.setItem('ab.scenario.m.items', 'two-items');
    let release: (value: unknown) => void = () => undefined;
    renderHost({ importer: () => new Promise((resolve) => (release = resolve)) });
    expect(screen.queryByText('loading')).toBeNull();
    await act(async () => release({ default: scenarios }));
    await waitFor(() => expect(screen.getByText('["a","b"]')).toBeInTheDocument());
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
