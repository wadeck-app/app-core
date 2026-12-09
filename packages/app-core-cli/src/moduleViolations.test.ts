import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from './check.js';
import { loadViewCheckContext } from './viewDiagnostics.js';
import { moduleViolations, summariseViolations, VIOLATIONS_CONFIG } from './moduleViolations.js';
import { DSL_COMPONENT_FILES, makeModule, removeModule } from './test-helpers/makeModule.js';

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
const DSL_RENDERER = fs.realpathSync(path.resolve(import.meta.dirname, '../../../node_modules/@wadeck-app/dsl-renderer'));

function moduleWith(files: Record<string, string | null>, installRules = true): string {
  const dir = makeModule({ ...DSL_COMPONENT_FILES, ...STYLED, ...files });
  dirs.push(dir);
  if (installRules) {
    fs.mkdirSync(path.join(dir, 'node_modules', '@wadeck-app'), { recursive: true });
    fs.symlinkSync(DSL_RENDERER, path.join(dir, 'node_modules', '@wadeck-app', 'dsl-renderer'), 'junction');
  }
  return dir;
}

describe('moduleViolations: the dsl-renderer rules on the components of a module', () => {
  it('says nothing for a module without .violations/config.ts', async () => {
    expect(await moduleViolations(moduleWith({}))).toEqual({ violations: [], problems: [] });
  });

  it('runs a rule the config lists and reports it at the rule\'s own severity (info) with file and line', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': true") }));
    expect(result.problems).toEqual([]);
    expect(result.violations.length).toBeGreaterThan(0);
    expect(result.violations.every((found) => found.rule === 'dsl-renderer/no-styling-in-business' && found.severity === 'info')).toBe(true);
    expect(result.violations.some((found) => found.file === 'src/dsl-components/Styled.tsx' && found.line > 0)).toBe(true);
  });

  it('takes the severity from the config, also when the rule is written as its one-line local file', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'./.violations/rules/no-styling-in-business.js': { $severity: 'error' }") }));
    expect(result.violations.length).toBeGreaterThan(0);
    expect(result.violations.every((found) => found.severity === 'error')).toBe(true);
  });

  it('runs no rule the config turns off, or does not list', async () => {
    expect((await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': { $severity: false }") }))).violations).toEqual([]);
    expect((await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'ts/no-export-star': true") }))).violations).toEqual([]);
  });

  it('says what to install when the module has no dsl-renderer that carries the rules', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': true") }, false));
    expect(result.violations).toEqual([]);
    expect(result.problems[0]).toContain('@wadeck-app/dsl-renderer/violations');
    expect(result.problems[0]).toContain('Install');
  });

  it('says why when the config cannot be read, instead of skipping it', async () => {
    const result = await moduleViolations(moduleWith({ [VIOLATIONS_CONFIG]: 'export default {' }));
    expect(result.violations).toEqual([]);
    expect(result.problems[0]).toContain(VIOLATIONS_CONFIG);
    expect(result.problems[0]).toContain('not run');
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

  it('reports info as a warning that names the rule and the files, and does not fail the module', async () => {
    const result = await run(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': true") }));
    expect(result.issues).toEqual([]);
    const line = result.warnings.find((warning) => warning.includes('dsl-renderer/no-styling-in-business'));
    expect(line).toContain('info');
    expect(line).toContain('src/dsl-components/Styled.tsx');
  });

  it('fails the module on error, with the rule, the file and the way out (forks/ marked @upstream)', async () => {
    const result = await run(moduleWith({ [VIOLATIONS_CONFIG]: config("'dsl-renderer/no-styling-in-business': { $severity: 'error' }") }));
    const issue = result.issues.find((found) => found.file === 'src/dsl-components/Styled.tsx' && found.problem.includes('dsl-renderer/no-styling-in-business'));
    expect(issue?.file).toBe('src/dsl-components/Styled.tsx');
    expect(issue?.fix).toContain('forks/');
    expect(issue?.fix).toContain('@upstream');
  });
});
