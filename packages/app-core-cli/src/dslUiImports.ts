import * as fs from 'node:fs';
import * as path from 'node:path';

export interface DslUiImportIssue {
  file: string;
  problem: string;
  fix: string;
}

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
// `import { A, type B, C as D } from '@wadeck-app/dsl-ui'`, but not `import type { ... }`.
const NAMED_IMPORT = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]@wadeck-app\/dsl-ui['"]/g;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : sourceFiles(full);
    }
    return SOURCE_FILE.test(entry.name) ? [full] : [];
  });
}

// The names a source imports by name from dsl-ui (types excluded: they do not exist at run time).
export function dslUiImportedNames(source: string): string[] {
  const names = new Set<string>();
  for (const match of source.matchAll(NAMED_IMPORT)) {
    if (match[1] !== undefined) {
      continue;
    }
    for (const part of (match[2] ?? '').split(',')) {
      const specifier = part.trim();
      if (specifier === '' || /^type\s/.test(specifier)) {
        continue;
      }
      names.add((specifier.split(/\s+as\s+/)[0] ?? specifier).trim());
    }
  }
  return [...names];
}

// The components of a module run on the dsl-ui of the shell: a name they import that the shell's copy does not export is `undefined` there, and the
// page fails with "Element type is invalid" (or "is not a function") only when it renders. `exports` is what the shell publishes in build-info.json.
export function checkDslUiImports(moduleDir: string, exports: readonly string[] | undefined): { issues: DslUiImportIssue[]; warnings: string[] } {
  const roots = ['dsl-components', 'dsl-forks'].map((folder) => path.join(moduleDir, 'src', folder)).filter((dir) => fs.existsSync(dir));
  if (roots.length === 0) {
    return { issues: [], warnings: [] };
  }
  const files = roots.flatMap(sourceFiles);
  if (exports === undefined) {
    const importsDslUi = files.some((file) => dslUiImportedNames(fs.readFileSync(file, 'utf8')).length > 0);
    return {
      issues: [],
      warnings: importsDslUi
        ? ['the names the components import from @wadeck-app/dsl-ui are not checked against what the shell serves: its build-info.json has no "dslUiExports" (the shell was built before it was written). Update app-core-cli ("app-core-cli update").']
        : [],
    };
  }
  const known = new Set(exports);
  const issues: DslUiImportIssue[] = [];
  for (const file of files) {
    const missing = dslUiImportedNames(fs.readFileSync(file, 'utf8')).filter((name) => !known.has(name));
    if (missing.length > 0) {
      issues.push({
        file: path.relative(moduleDir, file).split(path.sep).join('/'),
        problem: `imports ${missing.map((name) => `"${name}"`).join(', ')} from @wadeck-app/dsl-ui, which the dsl-ui of the shell does not export: the component would be undefined on the page ("Element type is invalid")`,
        fix: 'Update the shell first ("app-core-cli update") if the name is newer than the dsl-ui it serves, otherwise fix the name or install the dsl-ui the shell serves in the module.',
      });
    }
  }
  return { issues, warnings: [] };
}
