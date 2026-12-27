import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ModulePage } from './ModulePage.js';
import { FetcherContext } from '../http/fetcherContext.js';
import { ModuleLibsProvider, useModuleLibs } from '../host/useModuleLibs.js';
import type { LoadedModuleSummary } from './types.js';

// Mirrors App.tsx: useModuleLibs(modules) feeds ModuleLibsProvider, ModulePage renders inside. Several modules declare a dsl-lib and their
// imports settle one after the other (as in the real app, within ~150 ms). Each `ready` bumps the registry generation, and ModuleLibGate
// keys the page on it: the page remounts and its initial load fires again.
const page = (id: string, withLib: boolean): LoadedModuleSummary =>
  ({
    id,
    version: '1.0.0',
    ...(withLib ? { dslLib: { entryUrl: `/lib/${id}.js` } } : {}),
    extensionPoints: [
      {
        kind: 'page',
        slot: 'nav',
        label: 'T',
        path: '/table',
        view: {},
        rawYaml: '$sources:\n  sessions:\n    $type: http\n    url: GET /api/modules/' + id + '/sessions\n    poll: 5s\n\n$type: Badge\nlabel: $sources.sessions.n\nvariant: info\n',
      },
    ],
  }) as unknown as LoadedModuleSummary;

describe('ModulePage mount loads', () => {
  it('loads each source once while the libs of the modules become ready one after the other', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return { n: 'ok' };
    }) as never;
    const ids = ['agent-manager', 'm2', 'm3', 'm4'];
    // Fresh arrays, equal content, as a refreshed module list would be.
    const makeModules = (): LoadedModuleSummary[] => ids.map((id) => page(id, true));
    const resolvers: Array<() => void> = [];
    const importer = (url: string): Promise<{ default?: unknown }> => new Promise((res) => resolvers.push(() => res({ default: [] })));
    let setModules: (m: LoadedModuleSummary[]) => void = () => {};

    function Host(): React.ReactElement {
      const [modules, set] = React.useState(makeModules);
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
    // The list is refreshed (new, equal objects) while the libs load.
    await act(async () => setModules(makeModules()));
    for (const resolve of resolvers.splice(0)) {
      await act(async () => resolve());
    }
    await screen.findByText('ok');
    await act(async () => {});
    expect(calls).toEqual(['GET /api/modules/agent-manager/sessions']);
  });
});
