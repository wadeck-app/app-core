import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ShellPage } from '../app/ShellPage.js';
import { createShellSourceType } from './shellSourceType.js';

const yaml = (name: string): string => `
$sources:
  view:
    $type: shell
    name: ${name}
$type: Text
text: $sources.view.message
`;

describe('shell source type', () => {
  it('validates the name and lists the known ones', () => {
    const type = createShellSourceType({ modules: {}, abTests: {} });
    expect(type.specKeys).toEqual(['name']);
    expect(type.validate('view', { name: 'modules' })).toEqual([]);
    expect(type.validate('view', {})[0]!.message).toMatch(/"name" is required.*modules, abTests/);
    expect(type.validate('view', { name: 'nope' })[0]!.message).toMatch(/"nope".*known: modules, abTests/);
    expect(type.typeOf!('view', { name: 'modules' })).toEqual({ typeExpr: 'unknown' });
  });

  it('answers the data of the shell under that name', async () => {
    const emit = { loading: vi.fn(), data: vi.fn(), error: vi.fn() };
    createShellSourceType({ modules: { loaded: 3 } }).subscribe({ name: 'modules' }, {}, emit);
    await waitFor(() => expect(emit.data).toHaveBeenCalledWith({ loaded: 3 }));
    expect(emit.error).not.toHaveBeenCalled();
  });

  it('answers nothing once cancelled, and an error for an unknown name', async () => {
    const emit = { loading: vi.fn(), data: vi.fn(), error: vi.fn() };
    createShellSourceType({ modules: 1 }).subscribe({ name: 'modules' }, {}, emit)();
    createShellSourceType({ modules: 1 }).subscribe({ name: 'x' }, {}, emit);
    await waitFor(() => expect(emit.error).toHaveBeenCalledTimes(1));
    expect(String((emit.error.mock.calls[0]![0] as Error).message)).toMatch(/no data named "x".*known: modules/);
    expect(emit.data).not.toHaveBeenCalled();
  });
});

describe('ShellPage with a typed source', () => {
  it('renders the data of the shell, without the fetcher', async () => {
    render(
      <MemoryRouter>
        <ShellPage yaml={yaml('modules')} data={{ modules: { message: 'hello shell' } }} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('hello shell')).toBeTruthy());
  });
});
