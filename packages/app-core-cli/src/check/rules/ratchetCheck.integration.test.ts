import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from '../../check.js';
import { BASE_MANIFEST, DSL_COMPONENT_FILES, makeModule, removeModule } from '#test-helpers/makeModule.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

const TODAY = new Date('2026-12-20T10:00:00Z');
const NATIVE = 'fork-native-controls';

// A fork drawing `count` native <select>: that many findings of fork-native-controls.
function forkWith(count: number): string {
  const selects = Array.from({ length: count }, () => '      <select />').join('\n');
  const block = ['/**', ' * @fork', ' * @upstream none', ' * @lacks nothing in dsl-ui draws this', ' * @considered Text', ' */'].join('\n');
  return `${block}\nexport function Fork() {\n  return (\n    <div>\n${selects}\n    </div>\n  );\n}\n`;
}

function moduleWith(id: string, count: number): string {
  const dir = makeModule({ ...DSL_COMPONENT_FILES, 'manifest.json': JSON.stringify({ ...BASE_MANIFEST, id, dslLib: { shared: { react: '^19' } } }), 'src/dsl-forks/Fork.tsx': forkWith(count) });
  dirs.push(dir);
  return dir;
}

const nativeIssues = (issues: Array<{ problem: string }>) => issues.filter((issue) => issue.problem.includes(NATIVE));

describe('check: the ratchet of fork-native-controls', () => {
  it('lets the findings of a module with a baseline through, as one warning, and reports the count', async () => {
    const result = await checkModule(moduleWith('task', 3), { today: TODAY });
    expect(nativeIssues(result.issues)).toEqual([]);
    expect(result.ratcheted).toEqual({ [NATIVE]: 3 });
    expect(result.warnings.filter((line) => line.startsWith('ratchet:') && line.includes(NATIVE))).toHaveLength(1);
  });

  it('refuses a module over its baseline: every finding listed, plus how many over', async () => {
    const result = await checkModule(moduleWith('task', 165), { today: TODAY });
    expect(result.ratcheted).toBeUndefined();
    expect(nativeIssues(result.issues).length).toBe(165 + 1);
    expect(result.issues.some((issue) => issue.problem.includes('3 over the baseline of 162'))).toBe(true);
  });

  it('keeps a module with no baseline strict', async () => {
    const result = await checkModule(moduleWith('other', 3), { today: TODAY });
    expect(nativeIssues(result.issues)).toHaveLength(3);
    expect(result.ratcheted).toBeUndefined();
  });

  it('keeps the module strict after the date', async () => {
    const result = await checkModule(moduleWith('task', 3), { today: new Date('2027-01-20T00:00:00Z') });
    expect(nativeIssues(result.issues)).toHaveLength(3);
  });

  it('does not let a config lower the rule, even for a module with a baseline', async () => {
    const dir = moduleWith('task', 3);
    fs.mkdirSync(path.join(dir, '.violations'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.violations', 'config.ts'), "export default { rules: { 'dsl-renderer/fork-native-controls': { $severity: 'warning' } } };\n");
    const result = await checkModule(dir, { today: TODAY });
    expect(result.issues.some((issue) => issue.problem.includes('cannot lower'))).toBe(true);
  });
});
