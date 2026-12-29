import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModuleView } from '../modules/ModuleView.js';

const yaml = `
$route: /things/:id
$sources:
  log:
    $type: sse
    url: /api/x/{id}/stream
    params: { id: $route.id }
$type: Text
text: $ctx.log.lines.0
`;

class FakeEventSource {
  static last: FakeEventSource | undefined;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string; lastEventId: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  close(): void {}
}

afterEach(() => vi.unstubAllGlobals());

describe('ModuleView: a source written with $type: sse', () => {
  it('opens the stream of the url filled from the route and gives the lines to the page', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    render(
      <MemoryRouter initialEntries={['/things/42']}>
        <Routes>
          <Route path="/things/:id" element={<ModuleView rawYaml={yaml} />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(FakeEventSource.last?.url).toBe('/api/x/42/stream'));
    act(() => FakeEventSource.last!.onmessage!({ data: 'bolt', lastEventId: '' }));
    await waitFor(() => expect(screen.getByText(/^bolt$/)).toBeTruthy());
  });
});
