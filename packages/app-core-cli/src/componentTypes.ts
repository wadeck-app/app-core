import * as fs from 'node:fs';
import * as path from 'node:path';

// The `componentTypes` of the typed binding check (dsl-renderer `buildPageTypesFile`): for a component name, the TypeScript type of its props, or why
// there is none. Never a silent default: a bound prop whose component has no answer fails the build naming the node.
export type ComponentTypeAnswer = { typeExpr: string; imports?: string[] } | { error: string };

// The components of the shell (dsl-ui): `componentTypes` of the build-info.json bundled with this CLI.
export function shellComponentTypes(shellMap: Readonly<Record<string, string>>, own?: { id: string; dir: string }): (name: string) => ComponentTypeAnswer {
  return (name) => {
    if (name.includes(':')) {
      return moduleComponentTypes(name, own);
    }
    // Built-in of dsl-renderer (rendered by the engine, no dsl-ui entry): its only prop is `items`, the array a `$sources` entry fills.
    if (name === 'ExtensionSlot') {
      return { typeExpr: '{ items?: readonly unknown[] }' };
    }
    const typeExpr = shellMap[name];
    return typeExpr === undefined
      ? { error: `the shell has no typed props for the component "${name}" (not a dsl-ui component of this shell, or its generated entry has no typed prop). Check the name against the components of dsl-ui.` }
      : { typeExpr: openRowType(typeExpr) };
  };
}

// `DataTableProps<Record<string, unknown>>` makes tsc refuse an `interface Row {...}` (no index signature) as a row type, which is what every response type is: the generic argument is opened to `any`, the prop is still an array.
function openRowType(typeExpr: string): string {
  return typeExpr.replace(/<Record<string, unknown>>$/, '<any>');
}

const OWN_PROPS_DIR = 'src/dsl-components';

// A component of a module (`<moduleId>:<Name>`). The module's own: its props type is `<Name>Props`, exported by src/dsl-components/<Name>Props.ts. Another module's: not typed yet
// (planned: `expose.components` of the modules it requires), said, never silently passed.
function moduleComponentTypes(name: string, own: { id: string; dir: string } | undefined): ComponentTypeAnswer {
  const colon = name.indexOf(':');
  const moduleId = name.slice(0, colon);
  const component = name.slice(colon + 1);
  if (own === undefined || moduleId !== own.id) {
    return { error: `"${name}" is a component of another module: the props of the components of other modules are not typed for the binding check yet (planned: \`expose.components\` of the modules it requires).` };
  }
  const base = `${component}Props`;
  const file = ['.ts', '.tsx'].map((ext) => path.join(own.dir, OWN_PROPS_DIR, base + ext)).find((candidate) => fs.existsSync(candidate));
  if (file === undefined) {
    return { error: `"${name}" is a component of this module and its props type is not found: create ${OWN_PROPS_DIR}/${base}.ts exporting \`export interface ${base} { ... }\` (the props the YAML node passes).` };
  }
  return { typeExpr: `import('${path.join(own.dir, OWN_PROPS_DIR, base).replace(/\\/g, '/')}.js').${base}` };
}
