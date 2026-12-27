import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { unusedStylesheetWarning } from './unusedStylesheet.js';

// A module that only calls dsl-ui components has no class of its own: its stylesheet is dead weight (thousands of lines of dsl-ui utilities) and shipping it
// risks overriding the shell's own rules.
describe('unusedStylesheetWarning', () => {
  const folders: string[] = [];
  const moduleWith = (files: Record<string, string>): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-css-'));
    folders.push(dir);
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    return dir;
  };
  afterEach(() => {
    for (const dir of folders.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  const SHEET = { 'src/dsl-components/style.css': '.x{}' };

  it('warns when there is a sheet and no component carries a class, with the way out', () => {
    const warning = unusedStylesheetWarning(moduleWith({ ...SHEET, 'src/dsl-components/index.ts': 'export default [];\n' }));
    expect(warning).toContain('src/dsl-components/style.css');
    expect(warning).toContain('delete style.css and the css step');
  });

  it('is quiet when a component of the module has a className', () => {
    expect(unusedStylesheetWarning(moduleWith({ ...SHEET, 'src/dsl-components/A.tsx': 'export const A = () => <b className="p-2" />;\n' }))).toBeUndefined();
  });

  it('is quiet when a fork of src/dsl-forks has a class', () => {
    expect(unusedStylesheetWarning(moduleWith({ ...SHEET, 'src/dsl-forks/F.tsx': "export const F = () => <b className={'p-2'} />;\n" }))).toBeUndefined();
  });

  it('takes `class:` and createElement props as classes too', () => {
    expect(unusedStylesheetWarning(moduleWith({ ...SHEET, 'src/dsl-components/A.ts': "export const a = createElement('b', { className: 'p-2' });\n" }))).toBeUndefined();
  });

  it('is quiet when the module has no sheet', () => {
    expect(unusedStylesheetWarning(moduleWith({ 'src/dsl-components/index.ts': 'export default [];\n' }))).toBeUndefined();
  });

  it('is quiet when the classes are in a component-lib package the components import', () => {
    const dir = moduleWith({
      ...SHEET,
      'src/dsl-components/index.ts': "import { A } from 'lib-a';\nexport default [A];\n",
      'node_modules/lib-a/package.json': '{"name":"lib-a"}',
      'node_modules/lib-a/src/generated/known-keys.json': '{}',
      'node_modules/lib-a/src/A.tsx': 'export const A = () => <b className="p-2" />;\n',
    });
    expect(unusedStylesheetWarning(dir)).toBeUndefined();
  });
});
