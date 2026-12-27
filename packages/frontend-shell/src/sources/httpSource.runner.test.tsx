import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { FetcherContext } from '../http/fetcherContext.js';
import { ModuleView } from '../modules/ModuleView.js';

const yaml = `
$route: /things/:id
$sources:
  thing:
    $type: http
    url: /api/x/{id}
    params: { id: $route.id }
$type: Text
text: $ctx.thing.name
`;

describe('ModuleView: a source written with $type: http', () => {
  it('requests the url filled from the route and gives the data to the page', async () => {
    const fetcher = vi.fn().mockResolvedValue({ name: 'bolt' });
    render(
      <FetcherContext.Provider value={fetcher}>
        <MemoryRouter initialEntries={['/things/42']}>
          <Routes>
            <Route path="/things/:id" element={<ModuleView rawYaml={yaml} />} />
          </Routes>
        </MemoryRouter>
      </FetcherContext.Provider>,
    );
    await waitFor(() => expect(screen.getByText(/^bolt$/)).toBeTruthy());
    expect(fetcher.mock.calls[0]![0]).toBe('/api/x/42');
  });
});
