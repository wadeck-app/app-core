import * as fs from 'node:fs';
import * as path from 'node:path';
import { findComponentLibRoots } from '../rules/libKnownKeys.js';

const SHEET = path.join('src', 'dsl-components', 'style.css');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
// A class given to an element: `className="..."`, `className={...}`, `{ className: '...' }`, `class="..."`.
const CLASS_USE = /\bclass(?:Name)?\s*[=:]/;

function sourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && SOURCE.test(entry.name) && !path.relative(dir, path.join(entry.parentPath, entry.name)).split(/[\\/]/).includes('node_modules'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// The stylesheet of the lib (`src/dsl-components/style.css`) is the Tailwind build of the classes the components use; when none carries a class it is
// thousands of lines of dsl-ui utilities for nothing, and the shell's own rules can be overridden by it. A warning that says what to delete, or undefined.
export function unusedStylesheetWarning(moduleDir: string): string | undefined {
  const root = path.resolve(moduleDir);
  if (!fs.existsSync(path.join(root, SHEET))) {
    return undefined;
  }
  const roots = [path.join(root, 'src', 'dsl-components'), path.join(root, 'src', 'dsl-forks'), ...findComponentLibRoots(root).map((lib) => path.join(lib, 'src'))];
  const carriesClass = roots.flatMap(sourceFiles).some((file) => CLASS_USE.test(fs.readFileSync(file, 'utf8')));
  if (carriesClass) {
    return undefined;
  }
  return `src/dsl-components/style.css exists but no component of src/dsl-components, src/dsl-forks or of the component-lib packages carries a className or class: the sheet is shipped for nothing and can override the rules of the shell. Fix: delete style.css and the css step of your build (a module that only calls dsl-ui components ships no sheet).`;
}
