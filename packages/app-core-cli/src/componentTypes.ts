// The `componentTypes` of the typed binding check (dsl-renderer `buildPageTypesFile`): for a component name, the TypeScript type of its props, or why
// there is none. Never a silent default: a bound prop whose component has no answer fails the build naming the node.
export type ComponentTypeAnswer = { typeExpr: string; imports?: string[] } | { error: string };

// The components of the shell (dsl-ui): `componentTypes` of the build-info.json bundled with this CLI.
export function shellComponentTypes(shellMap: Readonly<Record<string, string>>): (name: string) => ComponentTypeAnswer {
  return (name) => {
    if (name.includes(':')) {
      return { error: `"${name}" is a component of a module: the props of module components are not typed for the binding check yet (planned: the module's own components and \`expose.components\` of the modules it requires).` };
    }
    const typeExpr = shellMap[name];
    return typeExpr === undefined
      ? { error: `the shell has no typed props for the component "${name}" (not a dsl-ui component of this shell, or its generated entry has no typed prop). Check the name against the components of dsl-ui.` }
      : { typeExpr };
  };
}
