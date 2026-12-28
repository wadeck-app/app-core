import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModulePage } from './ModulePage.js';
import { FreshView } from './FreshView.js';
import { FetcherContext } from '../http/fetcherContext.js';
import { fetcher as realFetcher } from '../http/fetcher.js';
import { onOtherModuleBuild, setModuleBuilds } from '../http/moduleBuild.js';
import type { LoadedModuleSummary } from './types.js';

const moduleAt = (build: string): LoadedModuleSummary =>
  ({
    id: 'mod',
    version: '1.0.0',
    build,
    extensionPoints: [
      { kind: 'page', slot: 'nav', label: 'T', path: '/p', view: {}, rawYaml: '$sources:\n  who:\n    $type: http\n    url: GET /api/modules/mod/who\n\n$type: Badge\nlabel: $sources.who.answer\n' },
    ],
  }) as unknown as LoadedModuleSummary;

describe('a page of a module that was updated', () => {
  it('runs its sources again when only the build changed', async () => {
    let answers = 0;
    const fetcher = (async () => ({ answer: `answer ${(answers += 1)}` })) as never;
    let setModules: (m: LoadedModuleSummary[]) => void = () => {};
    function Host(): React.ReactElement {
      const [modules, set] = React.useState([moduleAt('1.0.0#1')]);
      setModules = set;
      return (
        <FetcherContext.Provider value={fetcher}>
          <MemoryRouter initialEntries={['/modules/mod/p']}>
            <Routes>
              <Route path="/modules/:moduleId/p" element={<ModulePage modules={modules} target={{ moduleId: 'mod', path: '/p' }} />} />
            </Routes>
          </MemoryRouter>
        </FetcherContext.Provider>
      );
    }
    render(<Host />);
    expect(await screen.findByText('answer 1')).toBeInTheDocument();
    await act(async () => setModules([moduleAt('1.0.0#2')]));
    expect(await screen.findByText('answer 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload view' })).toBeNull();
  });
});

describe('FreshView', () => {
  const view = (build: string): React.ReactElement => (
    <FreshView moduleId="mod" build={build} rawYaml={`yaml ${build}`}>
      {(yaml, shown) => (
        <div key={shown}>
          <p>{yaml}</p>
          <div role="textbox" aria-label="name" contentEditable suppressContentEditableWarning />
          <span role="switch" aria-checked="false" tabIndex={0}>
            on
          </span>
        </div>
      )}
    </FreshView>
  );

  it('keeps what was typed, says so, and reloads only when asked', () => {
    const { rerender } = render(view('1'));
    screen.getByLabelText('name').textContent = 'draft';
    fireEvent.input(screen.getByLabelText('name'));
    rerender(view('2'));
    expect(screen.getByLabelText('name')).toHaveTextContent('draft');
    expect(screen.getByText('yaml 1')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Module "mod" was updated');
    fireEvent.click(screen.getByRole('button', { name: 'Reload view' }));
    expect(screen.getByText('yaml 2')).toBeInTheDocument();
    expect(screen.getByLabelText('name')).toBeEmptyDOMElement();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('counts a control that sends no input event', () => {
    const { rerender } = render(view('1'));
    fireEvent.click(screen.getByRole('switch'));
    rerender(view('2'));
    expect(screen.getByText('yaml 1')).toBeInTheDocument();
  });

  it('takes the new build at once when nothing was typed', () => {
    const { rerender } = render(view('1'));
    rerender(view('2'));
    expect(screen.getByText('yaml 2')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('the fetcher and the build of a module', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setModuleBuilds([]);
  });

  const answer = (status: number, body: unknown, build: string): Response => new Response(JSON.stringify(body), { status, headers: { 'x-app-core-module-build': build } });

  it('sends the known build with a write only, and sends a refused one once', async () => {
    const sent: Array<Record<string, string>> = [];
    vi.stubGlobal('fetch', async (_path: string, init: { headers: Record<string, string> }) => {
      sent.push(init.headers);
      return answer(409, { error: 'module-stale', message: 'Nothing was done' }, '1.0.0#2');
    });
    setModuleBuilds([{ id: 'mod', build: '1.0.0#1' }]);
    const refresh = vi.fn();
    const stop = onOtherModuleBuild(refresh);
    await expect(realFetcher('POST /api/modules/mod/save')).rejects.toMatchObject({ status: 409, code: 'module-stale', message: 'Nothing was done' });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.['x-app-core-module-build']).toBe('1.0.0#1');
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    await expect(realFetcher('GET /api/modules/mod/who')).rejects.toBeDefined();
    expect(sent[1]?.['x-app-core-module-build']).toBeUndefined();
    stop();
  });

  it('asks for the list again when an answer has another build', async () => {
    vi.stubGlobal('fetch', async () => answer(200, {}, '1.0.0#2'));
    setModuleBuilds([{ id: 'mod', build: '1.0.0#1' }]);
    const refresh = vi.fn();
    const stop = onOtherModuleBuild(refresh);
    await realFetcher('GET /api/modules/mod/who');
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });
});
