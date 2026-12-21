// The props type of each dsl-ui component the shell registers, read from the generated entries (src/generated/entries.tsx): every typed prop line there ends
// with `as import('<module>').<Name>Props['<prop>']`. The map is written in build-info.json (`componentTypes`): what `app-core-cli check` hands to the typed
// binding check (dsl-renderer's `componentTypes`), so a page's `$sources` binding is compiled against the real props of the component.
const LINE = /'([A-Za-z0-9]+)\.[A-Za-z0-9_]+', '[a-z]+', (?:true|false)\) as import\('([^']+)'\)\.([A-Za-z0-9_]+(?:<[^\n]*?>)?)\['[A-Za-z0-9_]+'\]/g;

export function componentPropTypes(entriesSource) {
  const found = {};
  for (const [, name, moduleFile, type] of entriesSource.matchAll(LINE)) {
    const expression = `import('${moduleFile}').${type}`;
    if (found[name] !== undefined && found[name] !== expression) {
      throw new Error(`The generated entries give two props types for "${name}": ${found[name]} and ${expression}. Regenerate them (npm run build in app-core).`);
    }
    found[name] = expression;
  }
  return Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
}
