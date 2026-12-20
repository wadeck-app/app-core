import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@wadeck-app/dsl-ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FetcherContext } from '../fetcherContext.js';
import { ModuleView } from '../ModuleView.js';
import { ShellNotifier } from '../ShellNotifier.js';

const yaml = `
$route: /things/:id
$actions:
  save: { $type: http, url: "POST /api/x/{id}", successMessage: "Saved", strictParams: true }
  drop: { $type: http, url: "DELETE /api/x/{id}/row", successMessage: "Dropped" }
$queries:
  look: { $type: get, url: "/api/x/{id}" }
$type: VerticalStack
items:
  - { $type: ActionButton, action: save, label: Save, body: { name: bolt } }
  - $type: DataTable
    rows: [{ id: "9", name: "job" }]
    columns:
      - { key: name, label: Name }
      - { type: actions, actions: [{ label: Drop, action: drop }] }
`;

function view(fetcher: ReturnType<typeof vi.fn>) {
  return render(
    <FetcherContext.Provider value={fetcher}>
      <MemoryRouter initialEntries={['/things/42']}>
        <ToastProvider>
          <ShellNotifier>
            <Routes>
              <Route path="/things/:id" element={<ModuleView rawYaml={yaml} />} />
            </Routes>
          </ShellNotifier>
        </ToastProvider>
      </MemoryRouter>
    </FetcherContext.Provider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('ModuleView: actions and queries written with $type', () => {
  it('a named action (an ActionButton runs as a row call) fills the url from the route, sends the button body and reports the success message', async () => {
    const fetcher = vi.fn().mockResolvedValue({});
    view(fetcher);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith('POST /api/x/42', { id: '' }, { name: 'bolt' }, undefined);
  });

  it('a row action fills the url from the clicked row', async () => {
    const fetcher = vi.fn().mockResolvedValue({});
    view(fetcher);
    fireEvent.click(await screen.findByRole('button', { name: 'Drop' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('DELETE /api/x/9/row', { id: '9' }, undefined, undefined));
    expect(await screen.findByText('Dropped')).toBeInTheDocument();
  });

  it('a failure shows the fetcher message and no type error is logged for the $queries entry of $type: get', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetcher = vi.fn().mockRejectedValue(Object.assign(new Error('queue is locked'), { status: 409 }));
    view(fetcher);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/queue is locked/)).toBeInTheDocument();
    expect(error.mock.calls.map((c) => String(c[0])).join('\n')).not.toMatch(/unknown action type|query-type-not-read/);
  });
});
