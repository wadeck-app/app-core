import { describe, expect, it } from 'vitest';
import { shellComponentTypes } from './componentTypes.js';

const MAP = { SearchBar: "import('@wadeck-app/dsl-ui/dist/components/table/SearchBar.js').SearchBarProps" };

describe('shellComponentTypes: the answer of the typed binding check for the components of the shell', () => {
  const answer = shellComponentTypes(MAP);
  it('gives the props type of a dsl-ui component', () => {
    expect(answer('SearchBar')).toEqual({ typeExpr: MAP.SearchBar });
  });
  it('answers the built-in ExtensionSlot of dsl-renderer (it is no dsl-ui entry): its only prop is the array of nodes', () => {
    expect(answer('ExtensionSlot')).toEqual({ typeExpr: '{ items?: readonly unknown[] }' });
  });
  it('opens the row type of a generic component: an interface (no index signature) is a valid row, a string is not an array', () => {
    const generic = shellComponentTypes({ DataTable: "import('@wadeck-app/dsl-ui/dist/components/table/DataTable.js').DataTableProps<Record<string, unknown>>" });
    expect(generic('DataTable')).toEqual({ typeExpr: "import('@wadeck-app/dsl-ui/dist/components/table/DataTable.js').DataTableProps<any>" });
  });
  it('names the component and what to do when the shell has no typed props for it', () => {
    const result = answer('Nope');
    expect(result).toEqual({ error: expect.stringContaining('"Nope"') });
    expect((result as { error: string }).error).toMatch(/no typed props/);
  });
  it('says a module component (<id>:<Name>) is not answered yet, instead of passing it silently', () => {
    expect((answer('task:Board') as { error: string }).error).toMatch(/task:Board.*module/);
  });
});
