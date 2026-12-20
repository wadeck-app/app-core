import { describe, expect, it } from 'vitest';
import { shellComponentTypes } from './componentTypes.js';

const MAP = { SearchBar: "import('@wadeck-app/dsl-ui/dist/components/table/SearchBar.js').SearchBarProps" };

describe('shellComponentTypes: the answer of the typed binding check for the components of the shell', () => {
  const answer = shellComponentTypes(MAP);
  it('gives the props type of a dsl-ui component', () => {
    expect(answer('SearchBar')).toEqual({ typeExpr: MAP.SearchBar });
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
