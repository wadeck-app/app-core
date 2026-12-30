import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { componentPropTypes } from '../componentPropTypes.mjs';

const LINE = (name: string, prop: string, file: string, type: string): string =>
  `\t\tconst ${prop} = coerceProp(resolveExpressionValue(node['${prop}'], ctx), '${name}.${prop}', 'string', false) as import('@wadeck-app/dsl-ui/dist/components/${file}.js').${type}['${prop}']\n`;

describe('componentPropTypes: the props type of each component, read from the generated entries', () => {
  it('maps a component name to the type expression of its props', () => {
    const map = componentPropTypes(LINE('SearchBar', 'urlParam', 'table/SearchBar', 'SearchBarProps') + LINE('SearchBar', 'placeholder', 'table/SearchBar', 'SearchBarProps') + LINE('Badge', 'label', 'display/labels/Badge', 'BadgeProps'));
    expect(map).toEqual({
      Badge: "import('@wadeck-app/dsl-ui/dist/components/display/labels/Badge.js').BadgeProps",
      SearchBar: "import('@wadeck-app/dsl-ui/dist/components/table/SearchBar.js').SearchBarProps",
    });
  });
  it('keeps the type arguments of a generic props type (DataTable)', () => {
    const line = "\t\tconst rows = coerceProp(resolveExpressionValue(node['rows'], ctx), 'DataTable.rows', 'array', true) as import('@wadeck-app/dsl-ui/dist/components/table/DataTable.js').DataTableProps<Record<string, unknown>>['rows']\n";
    expect(componentPropTypes(line)).toEqual({
      DataTable: "import('@wadeck-app/dsl-ui/dist/components/table/DataTable.js').DataTableProps<Record<string, unknown>>",
    });
  });
  it('refuses a component whose props type differs between two of its lines (the generated file is inconsistent)', () => {
    expect(() => componentPropTypes(LINE('X', 'a', 'a/X', 'XProps') + LINE('X', 'b', 'a/X', 'OtherProps'))).toThrow(/"X".*XProps.*OtherProps/s);
  });
  it('finds many components in the real generated entries of the shell', () => {
    const real = fs.readFileSync(path.resolve(import.meta.dirname, 'generated/entries.tsx'), 'utf8');
    const map = componentPropTypes(real);
    expect(Object.keys(map).length).toBeGreaterThan(50);
    expect(map['SearchBar']).toContain('SearchBarProps');
  });
});
