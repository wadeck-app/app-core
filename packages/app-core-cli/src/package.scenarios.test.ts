import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { checkModule } from './check.js';
import { packageModule, validatePackagedOutput } from './package.js';
import { makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];

function module_(overrides: Record<string, string | null> = {}): string {
  const dir = makeModule(overrides);
  dirs.push(dir);
  return dir;
}

function outDir(): string {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-out-'));
  dirs.push(base);
  return path.join(base, 'dist-module');
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

// Plain objects: the module under test has no node_modules, so it cannot import the SDK helper; defineScenarios only returns its argument.
const SCENARIO_FILES: Record<string, string> = {
  'src/commons/greeting.ts': "export const GREETING: string = 'hello';\n",
  'src/dsl-scenarios/index.ts':
    "import { GREETING } from '../commons/greeting.js';\n" +
    "export default [{ id: 'empty', label: GREETING, create: () => ({ routes: { 'GET /api/modules/tiny/items': () => ({ body: [] }) } }) }];\n",
};

describe('packageModule: scenarios', () => {
  it('builds src/dsl-scenarios into dsl-lib/scenarios.mjs and declares it, without any dslLib', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(SCENARIO_FILES), outDir: out, version: '1.0.0' });

    const built = fs.readFileSync(path.join(out, 'dsl-lib', 'scenarios.mjs'), 'utf8');
    expect(built).toContain('hello');
    expect(built).toMatch(/export\s*\{/);
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest['scenarios']).toEqual({ entry: './dsl-lib/scenarios.mjs' });
    expect(manifest['dslLib']).toBeUndefined();
    expect(fs.existsSync(path.join(out, 'dsl-lib', 'entries.mjs'))).toBe(false);
  });

  it('writes neither the file nor the manifest field for a module without src/dsl-scenarios', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
    expect(fs.existsSync(path.join(out, 'dsl-lib'))).toBe(false);
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest['scenarios']).toBeUndefined();
  });

  // check parses every file first and names it, so a syntax error never reaches the build.
  it('refuses a syntax error in the entry at check, naming the file', async () => {
    const dir = module_({ 'src/dsl-scenarios/index.ts': 'export default [ {;\n' });
    await expect(packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/src\/dsl-scenarios\/index\.ts: cannot be parsed/);
  });

  it('names the scenarios build when the bundle fails after check passed (an unresolvable import)', async () => {
    const dir = module_({ 'src/dsl-scenarios/index.ts': "import x from './does-not-exist.js';\nexport default [x];\n" });
    await expect(packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/Building the scenarios \(src\/dsl-scenarios\/index\.ts\) failed/);
  });

  it('validatePackagedOutput refuses a scenarios.entry that is missing from the output', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(SCENARIO_FILES), outDir: out, version: '1.0.0' });
    fs.rmSync(path.join(out, 'dsl-lib', 'scenarios.mjs'));
    expect(() => validatePackagedOutput(out)).toThrow(/scenarios\.entry.*does not exist/);
  });
});

describe('check: src/dsl-scenarios', () => {
  const issuesOf = async (overrides: Record<string, string | null>) => (await checkModule(module_(overrides))).issues;

  it('passes with an entry that default-exports and imports commons', async () => {
    expect(await issuesOf(SCENARIO_FILES)).toEqual([]);
  });

  it('allows React imports', async () => {
    const issues = await issuesOf({ 'src/dsl-scenarios/index.ts': "import { useState } from 'react';\nexport default [useState];\n" });
    expect(issues).toEqual([]);
  });

  it('rejects a Node builtin, naming the file and the fix', async () => {
    const issues = await issuesOf({ 'src/dsl-scenarios/index.ts': "import fs from 'node:fs';\nexport default [fs];\n" });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ file: 'src/dsl-scenarios/index.ts' });
    expect(issues[0]?.problem).toMatch(/Node builtin "node:fs".*src\/dsl-scenarios/);
    expect(issues[0]?.fix).toMatch(/browser/);
  });

  it('requires src/dsl-scenarios/index.ts when the folder has files', async () => {
    const issues = await issuesOf({ 'src/dsl-scenarios/other.ts': 'export const x = 1;\n' });
    const issue = issues.find((i) => i.file === 'src/dsl-scenarios/index.ts');
    expect(issue?.problem).toMatch(/missing/);
    expect(issue?.fix).toMatch(/defineScenarios/);
  });

  it('requires a default export in the entry', async () => {
    const issues = await issuesOf({ 'src/dsl-scenarios/index.ts': 'export const x = 1;\n' });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.file).toBe('src/dsl-scenarios/index.ts');
    expect(issues[0]?.problem).toMatch(/default export/);
  });

  it('forbids importing the backend, and the backend, dsl-components and commons importing it', async () => {
    const issues = await issuesOf({
      'src/dsl-scenarios/index.ts': "import { x } from '../backend/other.js';\nexport default [x];\n",
      'src/backend/other.ts': 'export const x = 1;\n',
      'src/backend/index.ts': "import s from '../dsl-scenarios/index.js';\nexport default function () { return s; }\n",
      'src/commons/greeting.ts': "export * from '../dsl-scenarios/index.js';\n",
    });
    expect(issues.map((i) => i.file).sort()).toEqual(['src/backend/index.ts', 'src/commons/greeting.ts', 'src/dsl-scenarios/index.ts']);
  });
});
