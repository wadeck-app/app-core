import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineScenarios } from '@wadeck-app/app-core-sdk/scenarios';
import { ButtonAction } from '@wadeck-app/dsl-ui';
import { useFetcher } from '#src/http/fetcherContext.js';
import { ScenarioHost } from './ScenarioHost.js';
import { useScenarioPanel } from '../controls/scenarioPanel.js';
import { getErrorMessage } from '#src/http/errors.js';

// What the control of the top bar would show and do, for the page under test.
function PanelProbe(): React.ReactElement {
  const panel = useScenarioPanel();
  return (
    <div>
      <p data-testid="chosen">{panel?.chosen ?? 'none'}</p>
      <ButtonAction label="restart" onClick={panel?.reset} />
    </div>
  );
}

// The page of the test asks its fetcher what the list is, and shows it: the real fetcher or the one of the chosen scenario.
function Page(): React.ReactElement {
  const fetcher = useFetcher();
  const [text, setText] = React.useState('loading');
  React.useEffect(() => {
    void Promise.resolve(fetcher('GET /api/modules/m/items')).then(
      (data) => setText(JSON.stringify(data)),
      (err: Error) => setText(`failed: ${getErrorMessage(err)}`),
    );
  }, [fetcher]);
  return <p>{text}</p>;
}

const scenarios = defineScenarios([
  { id: 'two-items', label: 'Two items', pages: ['/items'], create: () => ({ routes: { 'GET /api/modules/m/items': () => ({ body: ['a', 'b'] }) } }) },
  { id: 'other-page', label: 'Elsewhere', pages: ['/other'], create: () => ({ routes: {} }) },
]);
const importer = async () => ({ default: scenarios });

function renderHost(over: Partial<Omit<React.ComponentProps<typeof ScenarioHost>, 'children'>> & { page?: React.ReactElement } = {}) {
  const { page = <Page />, ...props } = over;
  return render(
    <>
      <ScenarioHost moduleId="m" scenariosUrl="/api/modules/m/_lib/scenarios.mjs?v=1" pagePath="/items" importer={importer} {...props}>
        {page}
      </ScenarioHost>
      <PanelProbe />
    </>,
  );
}

// The real backend: the spy every test can ask whether it was reached (the page replaces globalThis.fetch while a scenario is chosen).
let realBackend: ReturnType<typeof vi.fn>;
beforeEach(() => {
  window.localStorage.clear();
  realBackend = vi.fn(async () => new Response(JSON.stringify(['real']), { status: 200 }));
  vi.stubGlobal('fetch', realBackend);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ScenarioHost', () => {
  it('renders the page with the real backend while no scenario is chosen', async () => {
    renderHost();
    expect(await screen.findByText('["real"]')).toBeInTheDocument();
  });

  it('runs the page against the scenario chosen with the scenario control (stored as scenario.<module>.<page>), and publishes it', async () => {
    window.localStorage.setItem('scenario.m.items', 'two-items');
    renderHost();
    expect(await screen.findByText('["a","b"]')).toBeInTheDocument();
    expect(screen.getByTestId('chosen')).toHaveTextContent('two-items');
    expect(realBackend).not.toHaveBeenCalled();
  });

  it('also answers the plain fetch of a component to a route of the module, and puts the real fetch back when the page goes', async () => {
    window.localStorage.setItem('scenario.m.items', 'two-items');
    function PlainFetchPage(): React.ReactElement {
      const [text, setText] = React.useState('loading');
      React.useEffect(() => {
        void fetch('/api/modules/m/items')
          .then((res) => res.json())
          .then((data) => setText(`plain ${JSON.stringify(data)}`));
      }, []);
      return <p>{text}</p>;
    }
    const view = renderHost({ page: <PlainFetchPage /> });
    expect(await screen.findByText('plain ["a","b"]')).toBeInTheDocument();
    expect(globalThis.fetch).not.toBe(realBackend);
    view.unmount();
    expect(globalThis.fetch).toBe(realBackend);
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

  it('starts the data of the scenario again on restart (a fresh instance), the page asks again', async () => {
    window.localStorage.setItem('scenario.m.items', 'counting');
    let created = 0;
    const counting = defineScenarios([{ id: 'counting', label: 'Counting', create: () => ((created += 1), { routes: { 'GET /api/modules/m/items': () => ({ body: [`instance ${created}`] }) } }) }]);
    renderHost({ importer: async () => ({ default: counting }) });
    expect(await screen.findByText('["instance 1"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'restart' }));
    expect(await screen.findByText('["instance 2"]')).toBeInTheDocument();
  });

  it('holds the page back until the scenarios are known, so it never asks the real backend first', async () => {
    window.localStorage.setItem('scenario.m.items', 'two-items');
    let release: (value: unknown) => void = () => undefined;
    renderHost({ importer: () => new Promise((resolve) => (release = resolve)) });
    expect(screen.queryByText('loading')).toBeNull();
    await act(async () => release({ default: scenarios }));
    await waitFor(() => expect(screen.getByText('["a","b"]')).toBeInTheDocument());
    expect(realBackend).not.toHaveBeenCalled();
  });
});
