import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ModulePage } from './ModulePage.js';
import { FetcherContext } from '../http/fetcherContext.js';
import { ModuleLibsProvider, useModuleLibs } from '../host/useModuleLibs.js';
import type { LoadedModuleSummary } from './types.js';

// The lifecycle the user asked for: a new bundle of a module changes what draws, and only that. The page keeps its sources (no second request, no
// "loading" again): it is rendered again, not mounted again.
const moduleAt = (entryUrl: string): LoadedModuleSummary =>
  ({
    id: 'agent-manager',
    version: '1.0.0',
    dslLib: { entryUrl },
    extensionPoints: [
      {
        kind: 'page',
        slot: 'nav',
        label: 'T',
        path: '/table',
        view: {},
        rawYaml: '$sources:\n  agents:\n    $type: http\n    url: GET /api/modules/agent-manager/agents\n\n$type: VerticalStack\nitems:\n  - $type: Badge\n    label: $sources.agents.n\n  - $type: agent-manager:Hello\n',
      },
    ],
  }) as unknown as LoadedModuleSummary;

// A lib whose component draws `text`: a new bundle is another component function with another text.
const lib = (text: string): { default: unknown[] } => ({
  default: [{ name: 'Hello', category: 'atomic', tags: [], render: () => <p>{text}</p> }],
});

describe('a new bundle of the lib of a module', () => {
  it('shows the new component and keeps the data the page had: its sources are not requested again', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return { n: 'agents-loaded' };
    }) as never;
    const importer = async (url: string): Promise<{ default?: unknown }> => lib(url.includes('v2') ? 'hello v2' : 'hello v1');
    let setModules: (m: LoadedModuleSummary[]) => void = () => {};

    function Host(): React.ReactElement {
      const [modules, set] = React.useState([moduleAt('/lib/v1.js')]);
      setModules = set;
      const statuses = useModuleLibs(modules, importer);
      return (
        <ModuleLibsProvider value={statuses}>
          <FetcherContext.Provider value={fetcher}>
            <MemoryRouter initialEntries={['/modules/agent-manager/table']}>
              <Routes>
                <Route path="/modules/:moduleId/table" element={<ModulePage modules={modules} target={{ moduleId: 'agent-manager', path: '/table' }} />} />
              </Routes>
            </MemoryRouter>
          </FetcherContext.Provider>
        </ModuleLibsProvider>
      );
    }

    render(<Host />);
    expect(await screen.findByText('hello v1')).toBeInTheDocument();
    expect(await screen.findByText('agents-loaded')).toBeInTheDocument();
    await act(async () => setModules([moduleAt('/lib/v2.js')]));
    expect(await screen.findByText('hello v2')).toBeInTheDocument();
    expect(screen.getByText('agents-loaded')).toBeInTheDocument();
    expect(screen.queryByText(/Loading/)).toBeNull();
    expect(calls).toEqual(['GET /api/modules/agent-manager/agents']);
  });

  it('finds a component that was unknown (its lib failed once, then loaded on the retry) without loading the sources again', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return { n: 'agents-loaded' };
    }) as never;
    let attempts = 0;
    const importer = async (): Promise<{ default?: unknown }> => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('server restarting');
      }
      return lib('hello after retry');
    };
    function Host(): React.ReactElement {
      const modules = React.useMemo(() => [moduleAt('/lib/v1.js')], []);
      const statuses = useModuleLibs(modules, importer);
      return (
        <ModuleLibsProvider value={statuses}>
          <FetcherContext.Provider value={fetcher}>
            <MemoryRouter initialEntries={['/modules/agent-manager/table']}>
              <Routes>
                <Route path="/modules/:moduleId/table" element={<ModulePage modules={modules} target={{ moduleId: 'agent-manager', path: '/table' }} />} />
              </Routes>
            </MemoryRouter>
          </FetcherContext.Provider>
        </ModuleLibsProvider>
      );
    }
    render(<Host />);
    // The retry of a failed lib comes after a delay (useModuleLibs RETRY_DELAYS_MS).
    expect(await screen.findByText('hello after retry', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(calls.length).toBeLessThanOrEqual(1);
  }, 10_000);
});
