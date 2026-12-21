// The `componentTypes` of the typed binding check (dsl-renderer `buildPageTypesFile`): for a component name, the TypeScript type of its props, or why
// there is none. Never a silent default: a bound prop whose component has no answer fails the build naming the node.
export type ComponentTypeAnswer = { typeExpr: string; imports?: string[] } | { error: string };

// The components of the shell (dsl-ui): `componentTypes` of the build-info.json bundled with this CLI.
export function shellComponentTypes(shellMap: Readonly<Record<string, string>>): (name: string) => ComponentTypeAnswer {
  return (name) => {
    if (name.includes(':')) {
      return { error: `"${name}" is a component of a module: the props of module components are not typed for the binding check yet (planned: the module's own components and \`expose.components\` of the modules it requires).` };
    }
    // Built-in of dsl-renderer (rendered by the engine, no dsl-ui entry): its only prop is `items`, the array a `$sources` entry fills.
    if (name === 'ExtensionSlot') return { typeExpr: '{ items?: readonly unknown[] }' };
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
