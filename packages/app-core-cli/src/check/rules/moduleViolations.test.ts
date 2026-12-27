import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from '../../check.js';
import { loadViewCheckContext } from '../views/viewDiagnostics.js';
import { moduleViolations, summariseViolations, VIOLATIONS_CONFIG } from './moduleViolations.js';
import { DSL_COMPONENT_FILES, makeModule, removeModule } from '#test-helpers/makeModule.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

const config = (rules: string): string => `export default { rules: { ${rules} } };\n`;
// A business component that draws: what no-styling-in-business is about.
const STYLED = { 'src/dsl-components/Styled.tsx': 'export function Styled() {\n  return <div className="p-2 text-red-500">hi</div>;\n}\n' };

// The dsl-renderer of this repo, as the module's own install of it (the rules are the ones of the dsl-renderer installed in the module).
const installed = (name: string): string => fs.realpathSync(path.resolve(import.meta.dirname, '../../../../../node_modules/@wadeck-app', name));

function moduleWith(files: Record<string, string | null>, installRules = true): string {
  const dir = makeModule({ ...DSL_COMPONENT_FILES, ...STYLED, ...files }, { withRenderer: false });
  dirs.push(dir);
  if (installRules) {
    fs.mkdirSync(path.join(dir, 'node_modules', '@wadeck-app'), { recursive: true });
    // dsl-ui too: no-duplicate-of-dsl-ui compares the components with the ones of the dsl-ui installed for the checked file.
    for (const name of ['dsl-renderer', 'dsl-ui']) {
      fs.symlinkSync(installed(name), path.join(dir, 'node_modules', '@wadeck-app', name), 'junction');
    }
  }
  return dir;
}

describe('moduleViolations: the dsl-renderer rules on the components of a module', () => {
  it('says nothing for a module without components', async () => {
    expect(await moduleViolations(moduleWith({ 'manifest.json': null, 'src/dsl-components/Hello.tsx': null, 'src/dsl-components/index.ts': null, 'src/dsl-components/Styled.tsx': null }, false))).toEqual({ violations: [], problems: [], notRun: [], ignored: [] });
  });

  it('judges a module that has no .violations/config.ts, every finding an error, with file and line', async () => {
    const result = await moduleViolations(moduleWith({}));
    expect(result.problems).toEqual([]);
    expect(result.violations.length).toBeGreaterThan(0);
    // component-has-story is a warning until the renderer's own date, then an error: it is not part of this assertion.
    expect(result.violations.filter((found) => found.rule !== 'dsl-renderer/component-has-story').every((found) => found.severity === 'error')).toBe(true);
    expect(result.violations.some((found) => found.rule === 'dsl-renderer/no-styling-in-business' && found.file === 'src/dsl-components/Styled.tsx' && found.line > 0)).toBe(true);
  });

  // The three layer rules cannot be lowered or turned off by the module: that is what makes the agents write the components cleanly.
  it('keeps a rule at error when the config lowers it, and names the config file and the rule it ignored', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': { $severity: 'info' }") }));
    const styling = result.violations.filter((found) => found.rule === 'dsl-renderer/no-styling-in-business');
    expect(styling.length).toBeGreaterThan(0);
    expect(styling.every((found) => found.severity === 'error')).toBe(true);
    expect(result.ignored).toHaveLength(1);
    expect(result.ignored[0]).toContain('.violations/config.ts');
    expect(result.ignored[0]).toContain('dsl-renderer/no-styling-in-business');
    expect(result.ignored[0]).toContain('cannot');
  });

  it('says nothing about a config that only repeats the default', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': true, 'dsl-renderer/fork-contract': { $severity: 'error' }") }));
    expect(result.ignored).toEqual([]);
  });

  it('ignores the lowering also when the rule is written as its one-line local file', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'./.violations/rules/no-styling-in-business.js': { $severity: 'warning' }") }));
    const styling = result.violations.filter((found) => found.rule === 'dsl-renderer/no-styling-in-business');
    expect(styling.length).toBeGreaterThan(0);
    expect(styling.every((found) => found.severity === 'error')).toBe(true);
    expect(result.ignored).toHaveLength(1);
  });

  it('reads the config of the repository root above the module, as the runner does for a monorepo', async () => {
    const repo = moduleWith({}, false);
    // The module is a folder of the repo: the config sits at the repo root, next to .git.
    fs.mkdirSync(path.join(repo, '.git'));
    fs.writeFileSync(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    const moduleDir = path.join(repo, 'packages', 'app-module-x');
    fs.mkdirSync(moduleDir, { recursive: true });
    fs.renameSync(path.join(repo, 'src'), path.join(moduleDir, 'src'));
    fs.mkdirSync(path.join(repo, '.violations'));
    fs.writeFileSync(path.join(repo, VIOLATIONS_CONFIG), config("'dsl-renderer/no-styling-in-business': { $severity: 'info' }"));
    fs.mkdirSync(path.join(repo, 'node_modules', '@wadeck-app'), { recursive: true });
    for (const name of ['dsl-renderer', 'dsl-ui']) {
      fs.symlinkSync(installed(name), path.join(repo, 'node_modules', '@wadeck-app', name), 'junction');
    }
    const result = await moduleViolations(moduleDir);
    expect(result.violations.filter((found) => found.rule === 'dsl-renderer/no-styling-in-business').length).toBeGreaterThan(0);
    expect(result.violations.filter((found) => found.rule === 'dsl-renderer/no-styling-in-business').every((found) => found.severity === 'error')).toBe(true);
    expect(result.ignored[0]).toContain('.violations/config.ts');
  });

  it('ignores the "@wadeck-app/dsl-renderer/violations/<rule>" form of a key too', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'@wadeck-app/dsl-renderer/violations/no-styling-in-business': { $severity: 'warning' }") }));
    const styling = result.violations.filter((found) => found.rule === 'dsl-renderer/no-styling-in-business');
    expect(styling.length).toBeGreaterThan(0);
    expect(styling.every((found) => found.severity === 'error')).toBe(true);
    expect(result.ignored).toHaveLength(1);
  });

  it('still runs a rule the config turns off', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': false, 'dsl-renderer/fork-contract': { $severity: false }") }));
    expect(result.violations.filter((found) => found.rule === 'dsl-renderer/no-styling-in-business').length).toBeGreaterThan(0);
    expect(result.ignored).toHaveLength(2);
  });

  it('says what to install when the module has no dsl-renderer that carries the rules', async () => {
    const result = await moduleViolations(moduleWith({}, false));
    expect(result.violations).toEqual([]);
    // The rules that did not run are `notRun`, never `problems`: check fails on them (a module cannot skip the rules by lacking the renderer).
    expect(result.notRun[0]).toContain('@wadeck-app/dsl-renderer/violations');
    expect(result.notRun[0]).toContain('Install');
    expect(result.problems).toEqual([]);
  });

  it('check fails (an issue, not a warning) when the rules could not run, naming the fix', async () => {
    const checked = await checkModule(moduleWith({}, false), { viewCheck: loadViewCheckContext() });
    const found = checked.issues.filter((issue) => issue.problem.includes('@wadeck-app/dsl-renderer/violations'));
    expect(found).toHaveLength(1);
    expect(found[0]!.fix).toContain('Install');
    expect(checked.warnings.join('\n')).not.toContain('@wadeck-app/dsl-renderer/violations');
  });

  it('says why when the config cannot be read, and runs the rules as errors', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: 'export default {' }));
    expect(result.violations.length).toBeGreaterThan(0);
    expect(result.problems[0]).toContain('config.ts');
    expect(result.problems[0]).toContain('run as errors');
  });
});

// The rules of the renderer are whatever its `dslLibRules` lists: a rule published later needs no release of the CLI, reads every file of the component
// roots (.tsx, .ts, tests, .css) and is as unbypassable as the first three.
describe('moduleViolations with a rule the CLI does not know', () => {
  // A dsl-renderer stand-in that lists one new rule; it reports every file it is given that ends with the extension in its config.
  const NEW_RULE = [
    "export const dslLibRules = [{",
    "  id: 'dsl-renderer/no-handwritten-css',",
    "  defaultSeverity: 'info',",
    "  async check(files) { return files.filter((file) => file.endsWith('.css')).map((file) => ({ file, line: 1, message: 'hand-written css' })); },",
    "}, {",
    "  id: 'dsl-renderer/no-look-pinning-tests',",
    "  defaultSeverity: 'info',",
    "  async check(files) { return files.filter((file) => /\\.test\\.tsx?$/.test(file)).map((file) => ({ file, line: 2, message: 'a test pins a class' })); },",
    "}];",
  ].join('\n');
  const withStub = (files: Record<string, string | null>): string => {
    const dir = makeModule({ ...DSL_COMPONENT_FILES, ...files }, { withRenderer: false });
    dirs.push(dir);
    const pkg = path.join(dir, 'node_modules', '@wadeck-app', 'dsl-renderer');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: '@wadeck-app/dsl-renderer', version: '0.0.0', type: 'module', exports: { './violations': './violations.js' } }));
    fs.writeFileSync(path.join(pkg, 'violations.js'), NEW_RULE);
    return dir;
  };

  it('gives the rules the css, the ts and the test files of the component roots, and runs every listed rule as an error', async () => {
    const result = await moduleViolations(
      withStub({ 'src/dsl-components/look.css': '.a { color: red; }', 'src/dsl-components/Hello.test.tsx': 'export {};', 'src/dsl-components/helpers.ts': 'export {};' }),
    );
    expect(result.problems).toEqual([]);
    const found = result.violations.map((violation) => `${violation.rule} ${violation.file}`).sort();
    expect(found).toContain('dsl-renderer/no-handwritten-css src/dsl-components/look.css');
    expect(found).toContain('dsl-renderer/no-look-pinning-tests src/dsl-components/Hello.test.tsx');
    expect(result.violations.every((violation) => violation.severity === 'error')).toBe(true);
  });

  it('gives the rules the files of src/dsl-forks too', async () => {
    const result = await moduleViolations(withStub({ 'src/dsl-forks/look.css': '.a { color: red; }' }));
    expect(result.violations.map((found) => found.file)).toContain('src/dsl-forks/look.css');
  });

  it('does not read node_modules', async () => {
    const dir = withStub({ 'src/dsl-components/node_modules/x/look.css': 'a {}' });
    expect((await moduleViolations(dir)).violations.filter((violation) => violation.file.includes('node_modules'))).toEqual([]);
  });

  it('refuses a config that lowers it, like the first three', async () => {
    const result = await moduleViolations(withStub({ 'src/dsl-components/look.css': 'a {}', [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-handwritten-css': false") }));
    expect(result.violations.some((violation) => violation.rule === 'dsl-renderer/no-handwritten-css' && violation.severity === 'error')).toBe(true);
    expect(result.ignored).toHaveLength(1);
    expect(result.ignored[0]).toContain('dsl-renderer/no-handwritten-css');
  });
});

// Only the components of the module are judged: its src/dsl-components and the packages that are its component lib (they commit src/generated/known-keys.json,
// the file their generate-entries script writes). A library the components merely import (an engine, a client) is not a dsl-ui lib.
describe('moduleViolations: which imported packages are the lib of the module', () => {
  const MARKUP = 'export function Drawn() {\n  return <div className="p-2">x</div>;\n}\n';
  const withPackages = (): string =>
    moduleWith({
      'src/dsl-components/Libs.ts': "import { Drawn as A } from 'lib-a';\nimport { Drawn as B } from 'engine';\nexport { A, B };\n",
      'node_modules/lib-a/package.json': '{"name":"lib-a"}',
      'node_modules/lib-a/src/generated/known-keys.json': '{}',
      'node_modules/lib-a/src/Drawn.tsx': MARKUP,
      'node_modules/engine/package.json': '{"name":"engine"}',
      'node_modules/engine/src/docs/Prose.tsx': MARKUP,
    });

  it('judges the packages that are the lib of the module (they commit the generated known keys)', async () => {
    const files = (await moduleViolations(withPackages())).violations.map((found) => found.file);
    expect(files.some((file) => file.includes('lib-a'))).toBe(true);
  });

  it('leaves alone a package the components merely import', async () => {
    const files = (await moduleViolations(withPackages())).violations.map((found) => found.file);
    expect(files.filter((file) => file.includes('engine'))).toEqual([]);
  });
});

describe('summariseViolations', () => {
  it('gives one line per rule and severity with the files that have the most findings first', () => {
    const at = (file: string) => ({ rule: 'dsl-renderer/no-styling-in-business', severity: 'info' as const, file, line: 1, message: 'm' });
    const lines = summariseViolations([at('a.tsx'), at('b.tsx'), at('b.tsx'), at('c.tsx')], 2);
    expect(lines).toEqual(['dsl-renderer/no-styling-in-business: 4 info in 3 file(s) (b.tsx x2, a.tsx x1, and 1 more file(s))']);
  });
});

describe('check and the dsl-renderer rules of the module', () => {
  const run = (dir: string) => checkModule(dir, { viewCheck: loadViewCheckContext() });

  it('fails the module of a config that softens or turns off the rules: the findings stay, and the config file is named with the way out', async () => {
    const result = await run(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': { $severity: 'info' }, 'dsl-renderer/fork-contract': false, 'dsl-renderer/no-duplicate-of-dsl-ui': false") }));
    expect(result.issues.some((found) => found.file === 'src/dsl-components/Styled.tsx' && found.problem.includes('dsl-renderer/no-styling-in-business'))).toBe(true);
    const attempts = result.issues.filter((found) => found.file === '.violations/config.ts');
    expect(attempts).toHaveLength(3);
    expect(attempts.map((found) => found.problem).join('\n')).toContain('dsl-renderer/fork-contract');
    expect(attempts.map((found) => found.problem).join('\n')).toContain('dsl-renderer/no-duplicate-of-dsl-ui');
    expect(attempts[0]?.fix).toContain('Remove');
  });

  it('fails a clean module too when its config tries to lower a rule (the line is dead and misleading)', async () => {
    const result = await run(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/fork-contract': false"), 'src/dsl-components/Styled.tsx': null }));
    expect(result.issues.filter((found) => found.file === '.violations/config.ts')).toHaveLength(1);
  });

  it('fails the module by default, with the rule, the file and the way out (forks/ marked @upstream), with no config at all', async () => {
    const result = await run(moduleWith({}));
    const issue = result.issues.find((found) => found.file === 'src/dsl-components/Styled.tsx' && found.problem.includes('dsl-renderer/no-styling-in-business'));
    expect(issue?.file).toBe('src/dsl-components/Styled.tsx');
    expect(issue?.fix).toContain('forks/');
    expect(issue?.fix).toContain('@upstream');
  });
});

// A rule the renderer marks `blocking: false` (the fork budget) reports at its own severity: it is listed in the warnings of `check`, never fails it.
describe('a rule the renderer marks as not blocking', () => {
  const RULES = [
    "export const dslLibRules = [{",
    "  id: 'dsl-renderer/fork-budget',",
    "  defaultSeverity: 'warning',",
    "  blocking: false,",
    "  async check(files) { return files.filter((file) => file.endsWith('Hello.tsx')).map((file) => ({ file, line: 1, message: '111 of 354 components are forks' })); },",
    "}, {",
    "  id: 'dsl-renderer/no-handwritten-css',",
    "  defaultSeverity: 'info',",
    "  async check(files) { return files.filter((file) => file.endsWith('.css')).map((file) => ({ file, line: 1, message: 'hand-written css' })); },",
    "}];",
  ].join('\n');
  const withRules = (files: Record<string, string | null>): string => {
    const dir = makeModule({ ...DSL_COMPONENT_FILES, ...files }, { withRenderer: false });
    dirs.push(dir);
    const pkg = path.join(dir, 'node_modules', '@wadeck-app', 'dsl-renderer');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: '@wadeck-app/dsl-renderer', version: '0.0.0', type: 'module', exports: { './violations': './violations.js' } }));
    fs.writeFileSync(path.join(pkg, 'violations.js'), RULES);
    return dir;
  };

  it('keeps its own severity, while the rules without the field stay errors', async () => {
    const result = await moduleViolations(withRules({ 'src/dsl-components/look.css': '.a { color: red; }' }));
    const budget = result.violations.filter((found) => found.rule === 'dsl-renderer/fork-budget');
    expect(budget.length).toBeGreaterThan(0);
    expect(budget.every((found) => found.severity === 'warning')).toBe(true);
    expect(result.violations.filter((found) => found.rule === 'dsl-renderer/no-handwritten-css').every((found) => found.severity === 'error')).toBe(true);
  });

  it('is listed in the warnings of check and does not fail it', async () => {
    const result = await checkModule(withRules({}), { viewCheck: loadViewCheckContext() });
    expect(result.issues.filter((found) => found.problem.includes('fork-budget'))).toEqual([]);
    expect(result.warnings.join('\n')).toContain('dsl-renderer/fork-budget');
  });
});
