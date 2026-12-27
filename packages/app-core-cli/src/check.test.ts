import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { checkModule, formatCheckIssues, legacyDslTypesAccepted, type CheckIssue } from './check.js';
import { BASE_MANIFEST, DSL_COMPONENT_FILES, makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];

function module_(overrides: Record<string, string | null> = {}): string {
  const dir = makeModule(overrides);
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

// Fails with the full list of issues when there are none expected, so a regression shows what was reported.
async function issuesOf(overrides: Record<string, string | null>): Promise<CheckIssue[]> {
  return (await checkModule(module_(overrides))).issues;
}

function only(issues: CheckIssue[], file: string): CheckIssue {
  const found = issues.filter((i) => i.file === file);
  if (found.length !== 1) {
    throw new Error(`expected exactly one issue for ${file}, got ${JSON.stringify(issues, null, 2)}`);
  }
  return found[0]!;
}

describe('checkModule: the response types file of the http sources', () => {
  it('accepts src/commons/dsl-types.ts, still accepts the old src/dsl-types.ts before the date, and refuses any other file directly under src', async () => {
    const commons = await issuesOf({ 'src/commons/dsl-types.ts': 'export interface Stats { n: number }\n' });
    expect(commons.filter((i) => i.file.endsWith('dsl-types.ts'))).toEqual([]);
    const old = await issuesOf({ 'src/dsl-types.ts': 'export interface Stats { n: number }\n' });
    expect(old.filter((i) => i.file === 'src/dsl-types.ts')).toEqual([]);
    const other = await issuesOf({ 'src/other.ts': 'export {};\n' });
    expect(other.some((i) => i.file === 'src/other.ts' && /not allowed directly under src/.test(i.problem))).toBe(true);
  });
  it('stops accepting the old place on LEGACY_DSL_TYPES_UNTIL', () => {
    expect(legacyDslTypesAccepted(new Date('2027-01-18T23:59:59Z'))).toBe(true);
    expect(legacyDslTypesAccepted(new Date('2027-01-19T00:00:00Z'))).toBe(false);
  });
});

describe('checkModule: a valid module', () => {
  it('passes and returns the parsed source manifest', async () => {
    const result = await checkModule(module_());
    expect(result.issues).toEqual([]);
    expect(result.manifest?.id).toBe('tiny');
  });

  it('still passes, but warns about a mistyped key of an extension point, with the key it looks like', async () => {
    const ep = { ...BASE_MANIFEST.extensionPoints[0], lable: 'Home', colour: 'red' };
    const result = await checkModule(module_({ 'manifest.json': JSON.stringify({ ...BASE_MANIFEST, extensionPoints: [ep] }) }));
    expect(result.issues).toEqual([]);
    expect(result.warnings).toEqual([
      expect.stringContaining('extensionPoints[0] has the key "lable", which app-core does not know: it is ignored. Did you mean "label"?'),
      expect.stringContaining('extensionPoints[0] has the key "colour"'),
    ]);
  });

  // Regression: "check ." reported every source file as unparsable (esbuild needs an absolute working dir).
  it('passes when the module folder is given as a relative path', async () => {
    const dir = module_();
    const relative = path.relative(process.cwd(), dir);
    expect(path.isAbsolute(relative)).toBe(false);
    const result = await checkModule(relative);
    expect(result.issues).toEqual([]);
  });

  it('warns that a style.css no component needs is shipped for nothing, with what to delete', async () => {
    const result = await checkModule(module_({ ...DSL_COMPONENT_FILES, 'src/dsl-components/style.css': '.x{}' }));
    expect(result.warnings.some((warning) => warning.includes('delete style.css and the css step'))).toBe(true);
  });

  it('does not warn about a style.css when a component carries a className', async () => {
    const result = await checkModule(module_({ ...DSL_COMPONENT_FILES, 'src/dsl-components/style.css': '.x{}', 'src/dsl-components/Hello.tsx': 'export function Hello() { return <div className="p-2" />; }\n' }));
    expect(result.warnings.some((warning) => warning.includes('style.css'))).toBe(false);
  });

  it('passes with a dsl-components library and a style.css', async () => {
    const result = await checkModule(module_({ ...DSL_COMPONENT_FILES, 'src/dsl-components/style.css': '.x{}' }));
    expect(result.issues).toEqual([]);
  });

  it('tolerates dotfiles, config files and the other allowed root entries', async () => {
    const issues = await issuesOf({
      '.eslintrc.json': '{}',
      '.prettierrc': '{}',
      'vitest.config.ts': 'export default {};',
      'tsconfig.build.json': '{}',
      'package-lock.json': '{}',
      'LICENSE': 'MIT',
      'node_modules/x/index.js': '',
      'dist-module/manifest.json': '{}',
    });
    expect(issues).toEqual([]);
  });
});

describe('checkModule: module folder', () => {
  it('reports a missing folder', async () => {
    const result = await checkModule(path.join(os.tmpdir(), 'app-core-cli-check-missing-folder'));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.problem).toMatch(/does not exist/);
  });
});

describe('checkModule: layout', () => {
  it('rejects an unknown root folder and names it', async () => {
    const issues = await issuesOf({ 'api-backend/backend.mjs': '' });
    const issue = only(issues, 'api-backend');
    expect(issue.problem).toMatch(/not allowed at the module root/);
    expect(issue.fix).toContain('src/');
  });

  it('rejects an unknown root file', async () => {
    const issue = only(await issuesOf({ 'notes.txt': 'x' }), 'notes.txt');
    expect(issue.problem).toMatch(/not allowed at the module root/);
  });

  it('rejects a missing src folder', async () => {
    const issues = await issuesOf({ 'src/backend/index.ts': null, 'src/commons/greeting.ts': null, 'src/dsl-views/home.yaml': null });
    expect(issues.map((i) => i.file)).toContain('src');
  });

  it('rejects any src folder other than the four known ones', async () => {
    const issue = only(await issuesOf({ 'src/utils/x.ts': '' }), 'src/utils');
    expect(issue.fix).toMatch(/backend.*dsl-views.*dsl-components.*commons/s);
  });

  it('rejects a loose file directly under src', async () => {
    only(await issuesOf({ 'src/index.ts': '' }), 'src/index.ts');
  });

  it('allows only yaml, yml and json in dsl-views', async () => {
    const issues = await issuesOf({ 'src/dsl-views/notes.txt': 'x', 'src/dsl-views/extra.yml': '$type: Badge\n', 'src/dsl-views/sub/more.json': '{}' });
    expect(issues.map((i) => i.file)).toEqual(['src/dsl-views/notes.txt']);
  });

  it('rejects .tsx and .jsx outside dsl-components, and allows them inside', async () => {
    const issues = await issuesOf({
      'src/backend/Page.tsx': 'export const A = 1;',
      'src/commons/Thing.jsx': 'export const B = 1;',
      ...DSL_COMPONENT_FILES,
    });
    expect(issues.map((i) => i.file).sort()).toEqual(['src/backend/Page.tsx', 'src/commons/Thing.jsx']);
    expect(only(issues, 'src/backend/Page.tsx').fix).toContain('src/dsl-components');
  });

  it('requires the backend entry src/backend/index.ts', async () => {
    const issue = only(await issuesOf({ 'src/backend/index.ts': null, 'src/backend/other.ts': 'export {};' }), 'src/backend/index.ts');
    expect(issue.problem).toMatch(/backend entry/);
    expect(issue.fix).toMatch(/export default/);
  });

  it('requires the backend entry to default-export something', async () => {
    const issue = only(await issuesOf({ 'src/backend/index.ts': 'export const nope = 1;\n' }), 'src/backend/index.ts');
    expect(issue.problem).toMatch(/default export/);
  });
});

describe('checkModule: imports', () => {
  it.each([
    ['react', "import { useState } from 'react';\nexport default () => useState;\n"],
    ['react-dom/client', "import { createRoot } from 'react-dom/client';\nexport default () => createRoot;\n"],
    ['react/jsx-runtime', "import 'react/jsx-runtime';\nexport default () => 1;\n"],
  ])('rejects %s in the backend', async (_name, source) => {
    const issue = only(await issuesOf({ 'src/backend/index.ts': source }), 'src/backend/index.ts');
    expect(issue.problem).toMatch(/React/);
    expect(issue.fix).toContain('src/dsl-components');
  });

  it('rejects react in commons even when the import is unused', async () => {
    const issue = only(await issuesOf({ 'src/commons/greeting.ts': "import { useState } from 'react';\nexport const GREETING = 'x';\n" }), 'src/commons/greeting.ts');
    expect(issue.problem).toMatch(/React/);
  });

  it('allows react in dsl-components', async () => {
    expect(await issuesOf(DSL_COMPONENT_FILES)).toEqual([]);
  });

  it('rejects node: imports in commons (static, dynamic and require)', async () => {
    const issues = await issuesOf({
      'src/commons/greeting.ts': "import fs from 'node:fs';\nexport const GREETING = String(fs);\n",
      'src/commons/dyn.ts': "export const load = () => import('node:path');\n",
      'src/commons/req.ts': "export const r = () => require('node:os');\n",
    });
    expect(issues.map((i) => i.file).sort()).toEqual(['src/commons/dyn.ts', 'src/commons/greeting.ts', 'src/commons/req.ts']);
    expect(issues[0]!.problem).toMatch(/node:/);
  });

  it('rejects a bare node builtin in commons', async () => {
    // The bare specifier is assembled so the repo's node: prefix rule does not flag this fixture text itself.
    const bareImport = `import { join } from '${'pa' + 'th'}';\nexport const GREETING = join('a', 'b');\n`;
    only(await issuesOf({ 'src/commons/greeting.ts': bareImport }), 'src/commons/greeting.ts');
  });

  it('allows node: imports in the backend', async () => {
    const source = "import { join } from 'node:path';\nexport default function () { join('a'); }\n";
    expect(await issuesOf({ 'src/backend/index.ts': source })).toEqual([]);
  });

  it('rejects commons importing backend or dsl-components', async () => {
    const issues = await issuesOf({
      'src/commons/a.ts': "import { x } from '../backend/index.js';\nexport const y = x;\n",
      'src/commons/b.ts': "export * from '../dsl-components/Hello.js';\n",
      ...DSL_COMPONENT_FILES,
    });
    expect(issues.map((i) => i.file).sort()).toEqual(['src/commons/a.ts', 'src/commons/b.ts']);
    expect(only(issues, 'src/commons/a.ts').problem).toMatch(/commons.*backend/s);
  });

  it('rejects backend importing dsl-components and the reverse', async () => {
    const issues = await issuesOf({
      ...DSL_COMPONENT_FILES,
      'src/backend/index.ts': "import { Hello } from '../dsl-components/Hello.js';\nexport default function () { return Hello; }\n",
      'src/dsl-components/index.ts': "import { x } from '../backend/index.js';\nexport default [x];\n",
    });
    expect(issues.map((i) => i.file).sort()).toEqual(['src/backend/index.ts', 'src/dsl-components/index.ts']);
  });

  it('allows backend and dsl-components to import commons', async () => {
    const issues = await issuesOf({
      ...DSL_COMPONENT_FILES,
      'src/dsl-components/index.ts': "import { GREETING } from '../commons/greeting.js';\nexport default [{ name: GREETING }];\n",
    });
    expect(issues).toEqual([]);
  });

  it('ignores an import that only appears in a comment or a string', async () => {
    const source = "// import 'react'\nconst s = \"import x from 'react'\";\nexport default function () { return s; }\n";
    expect(await issuesOf({ 'src/backend/index.ts': source })).toEqual([]);
  });

  it('names the file when it does not parse', async () => {
    const issue = only(await issuesOf({ 'src/commons/greeting.ts': 'export const = ;\n' }), 'src/commons/greeting.ts');
    expect(issue.problem).toMatch(/cannot be parsed/);
  });
});

describe('checkModule: manifest', () => {
  it('reports a missing manifest.json', async () => {
    const issue = only(await issuesOf({ 'manifest.json': null }), 'manifest.json');
    expect(issue.problem).toMatch(/No manifest/);
  });

  it('reports invalid JSON', async () => {
    only(await issuesOf({ 'manifest.json': '{ nope' }), 'manifest.json');
  });

  it('reports a missing id with the zod path', async () => {
    const issue = only(await issuesOf({ 'manifest.json': JSON.stringify({ extensionPoints: BASE_MANIFEST.extensionPoints }) }), 'manifest.json');
    expect(issue.problem).toMatch(/id/);
  });

  it.each(['backendEntryPath', 'version'])('rejects the output-only key %s in the source manifest and explains why', async (key) => {
    const manifest = JSON.stringify({ ...BASE_MANIFEST, [key]: './src/backend/index.ts' });
    const issue = only(await issuesOf({ 'manifest.json': manifest }), 'manifest.json');
    expect(issue.problem).toContain(key);
    expect(issue.fix).toMatch(/package/);
  });

  it('rejects dslLib.entry and dslLib.css in the source manifest', async () => {
    const manifest = JSON.stringify({ ...BASE_MANIFEST, dslLib: { entry: './dsl-lib/e.mjs', css: './dsl-lib/s.css', shared: {} } });
    const issue = only(await issuesOf({ ...DSL_COMPONENT_FILES, 'manifest.json': manifest }), 'manifest.json');
    expect(issue.problem).toMatch(/entry/);
  });

  it('reports a referenced view file that does not exist', async () => {
    const issue = only(await issuesOf({ 'src/dsl-views/home.yaml': null, 'src/dsl-views/other.yaml': '$type: Badge\n' }), 'src/dsl-views/home.yaml');
    expect(issue.problem).toMatch(/referenced by manifest.json.*does not exist/s);
  });

  it('rejects a view path outside src/dsl-views', async () => {
    const manifest = JSON.stringify({
      ...BASE_MANIFEST,
      extensionPoints: [{ kind: 'page', slot: 'nav', view: { type: 'path', value: './elsewhere/home.yaml' } }],
    });
    const issue = only(await issuesOf({ 'manifest.json': manifest, 'elsewhere/home.yaml': '$type: Badge\n' }), 'elsewhere/home.yaml');
    expect(issue.problem).toMatch(/src\/dsl-views/);
  });

  it('rejects a view file whose YAML does not parse', async () => {
    only(await issuesOf({ 'src/dsl-views/home.yaml': '$type: [unclosed\n' }), 'src/dsl-views/home.yaml');
  });

  it('requires src/dsl-components/index.ts when dslLib is declared', async () => {
    const issue = only(await issuesOf({ 'manifest.json': DSL_COMPONENT_FILES['manifest.json']! }), 'src/dsl-components/index.ts');
    expect(issue.problem).toMatch(/dslLib/);
  });

  it('requires dslLib in the manifest when src/dsl-components exists', async () => {
    const issue = only(await issuesOf({ ...DSL_COMPONENT_FILES, 'manifest.json': JSON.stringify(BASE_MANIFEST) }), 'manifest.json');
    expect(issue.problem).toMatch(/dsl-components/);
  });
});

describe('checkModule: publishing hygiene', () => {
  it('requires a .gitignore', async () => {
    const issue = only(await issuesOf({ '.gitignore': null }), '.gitignore');
    expect(issue.fix).toContain('dist-module');
  });

  it('requires dist-module in .gitignore', async () => {
    const issue = only(await issuesOf({ '.gitignore': 'node_modules\n' }), '.gitignore');
    expect(issue.problem).toMatch(/dist-module/);
  });

  it.each(['dist-module', '/dist-module', 'dist-module/', '/dist-module/'])('accepts %s in .gitignore', async (line) => {
    expect(await issuesOf({ '.gitignore': `# build\n${line}\n` })).toEqual([]);
  });

  it('does not accept dist-module inside a comment or another word', async () => {
    only(await issuesOf({ '.gitignore': '# dist-module\nmy-dist-module-x\n' }), '.gitignore');
  });

  it('requires package.json files to equal ["dist-module"] when package.json exists', async () => {
    for (const files of [undefined, ['dist-module', 'src'], ['src']]) {
      const issue = only(await issuesOf({ 'package.json': JSON.stringify({ name: 'tiny', files }) }), 'package.json');
      expect(issue.fix).toContain('"files": ["dist-module"]');
    }
  });

  it('does not require package.json itself', async () => {
    expect(await issuesOf({ 'package.json': null })).toEqual([]);
  });

  it('reports a package.json that is not valid JSON', async () => {
    only(await issuesOf({ 'package.json': '{ nope' }), 'package.json');
  });
});

describe('checkModule: reporting', () => {
  it('collects every issue instead of stopping at the first', async () => {
    const issues = await issuesOf({ 'notes.txt': 'x', '.gitignore': null, 'src/backend/Page.tsx': '' });
    expect(issues.map((i) => i.file).sort()).toEqual(['.gitignore', 'notes.txt', 'src/backend/Page.tsx']);
  });

  it('formats each issue with its file and fix', async () => {
    const dir = module_({ '.gitignore': null });
    const { issues } = await checkModule(dir);
    const text = formatCheckIssues(dir, issues);
    expect(text).toContain(dir);
    expect(text).toContain('.gitignore');
    expect(text).toContain('Fix:');
    expect(text).toMatch(/1 problem/);
  });
});

describe('checkModule: lifecycle hooks', () => {
  const lifecycle = { ...BASE_MANIFEST, lifecycle: { teardown: './src/backend/teardown.ts', migrate: './src/backend/migrate.ts' } };
  const hookFile = 'export default async function (ctx: { dataDir: string }): Promise<void> {\n  void ctx.dataDir;\n}\n';
  const withHooks = (overrides: Record<string, string | null> = {}): Record<string, string | null> => ({
    'manifest.json': JSON.stringify(lifecycle),
    'src/backend/teardown.ts': hookFile,
    'src/backend/migrate.ts': hookFile,
    ...overrides,
  });

  it('passes with both hooks present and default-exporting a function', async () => {
    expect(await issuesOf(withHooks())).toEqual([]);
  });

  it('names a declared hook file that does not exist, with the fix', async () => {
    const issue = only(await issuesOf(withHooks({ 'src/backend/migrate.ts': null })), 'src/backend/migrate.ts');
    expect(issue.problem).toContain('lifecycle.migrate');
    expect(issue.problem).toContain('does not exist');
    expect(issue.fix).toContain('remove lifecycle.migrate');
  });

  it('names a hook file without a default export', async () => {
    const issue = only(await issuesOf(withHooks({ 'src/backend/teardown.ts': 'export function teardown() {}\n' })), 'src/backend/teardown.ts');
    expect(issue.problem).toBe('the teardown hook has no default export');
    expect(issue.fix).toContain('previousVersion');
  });

  it('refuses a hook outside src/backend', async () => {
    const manifest = { ...BASE_MANIFEST, lifecycle: { teardown: './src/commons/teardown.ts' } };
    const issue = only(await issuesOf({ 'manifest.json': JSON.stringify(manifest), 'src/commons/teardown.ts': hookFile }), 'manifest.json');
    expect(issue.problem).toContain('lifecycle.teardown "./src/commons/teardown.ts" must be a .ts or .js file inside src/backend');
  });

  it('refuses the backend entry as a hook', async () => {
    const manifest = { ...BASE_MANIFEST, lifecycle: { migrate: './src/backend/index.ts' } };
    const issue = only(await issuesOf({ 'manifest.json': JSON.stringify(manifest) }), 'manifest.json');
    expect(issue.problem).toContain('points at the backend entry');
  });

  it('reports a hook that cannot be parsed once, as a source file problem', async () => {
    const issues = await issuesOf(withHooks({ 'src/backend/teardown.ts': 'export default function ( {\n' }));
    expect(only(issues, 'src/backend/teardown.ts').problem).toContain('cannot be parsed');
  });

  it('rejects an unknown lifecycle key in the manifest', async () => {
    const manifest = { ...BASE_MANIFEST, lifecycle: { setup: './src/backend/index.ts' } };
    expect(only(await issuesOf({ 'manifest.json': JSON.stringify(manifest) }), 'manifest.json').problem).toContain('lifecycle');
  });
});

// The fork layer: the hand-written components that draw live in src/dsl-forks (each file carries an @fork block); business components import them, a fork never
// imports a business component.
describe('checkModule: src/dsl-forks', () => {
  const FORK = "/**\n * @fork\n * @upstream none\n * @lacks nothing in dsl-ui draws this diagram\n * @considered Text\n */\nexport function Fork() {\n  return <div />;\n}\n";

  it('accepts a fork with markup there (.tsx is allowed), imported by a business component', async () => {
    const issues = await issuesOf({
      ...DSL_COMPONENT_FILES,
      'src/dsl-forks/Fork.tsx': FORK,
      'src/dsl-components/index.ts': "import { Fork } from '../dsl-forks/Fork.js';\nexport default [{ name: 'F', render: () => Fork }];\n",
    });
    expect(issues.filter((i) => i.file.startsWith('src/dsl-forks') || i.problem.includes('dsl-forks'))).toEqual([]);
  });

  it('refuses a fork that imports a business component, saying where the shared code goes', async () => {
    const issue = only(
      await issuesOf({
        ...DSL_COMPONENT_FILES,
        'src/dsl-forks/Fork.tsx': FORK.replace('export function', "import { x } from '../dsl-components/Hello.js';\nexport const y = x;\nexport function"),
      }),
      'src/dsl-forks/Fork.tsx',
    );
    expect(issue.problem).toContain('src/dsl-forks must not import from src/dsl-components');
    expect(issue.fix).toContain('src/commons');
  });

  it('refuses a backend or commons file that imports a fork', async () => {
    const issues = await issuesOf({
      ...DSL_COMPONENT_FILES,
      'src/dsl-forks/Fork.tsx': FORK,
      'src/commons/greeting.ts': "import { Fork } from '../dsl-forks/Fork.js';\nexport const GREETING = String(Fork);\n",
    });
    expect(only(issues, 'src/commons/greeting.ts').problem).toContain('src/commons must not import from src/dsl-forks');
  });

  // An import through a tsconfig "paths" alias is a folder import like a relative one: the layer rules read it.
  it('refuses a fork that imports a business component through a tsconfig paths alias', async () => {
    const issue = only(
      await issuesOf({
        ...DSL_COMPONENT_FILES,
        'tsconfig.json': '{\n  // aliases\n  "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["./src/*"], }, },\n}\n',
        'src/dsl-forks/Fork.tsx': FORK.replace('export function', "import { x } from '@/dsl-components/Hello.js';\nexport const y = x;\nexport function"),
      }),
      'src/dsl-forks/Fork.tsx',
    );
    expect(issue.problem).toContain('src/dsl-forks must not import from src/dsl-components');
  });

  // The pattern "@/*" holds a slash and a star: not the start of a comment (a later real block comment must not be taken for its end).
  it('reads a tsconfig whose paths patterns end with /* and which has real comments after them', async () => {
    const tsconfig = [
      '{',
      '  "compilerOptions": {',
      '    "baseUrl": ".",',
      '    "paths": { "@/*": ["./src/*"], "@lib/*": ["./src/commons/*"] },',
      '    /* real block comment */',
      '    "strict": true, // trailing line comment',
      '    "url": "http://example.test/a"',
      '  }',
      '}',
    ].join('\n');
    const issue = only(
      await issuesOf({
        ...DSL_COMPONENT_FILES,
        'tsconfig.json': tsconfig,
        'src/dsl-forks/Fork.tsx': FORK.replace('export function', "import { x } from '@/dsl-components/Hello.js';\nexport const y = x;\nexport function"),
      }),
      'src/dsl-forks/Fork.tsx',
    );
    expect(issue.problem).toContain('src/dsl-forks must not import from src/dsl-components');
  });

  it('accepts an aliased import between allowed folders, and says what is wrong with a tsconfig it cannot read', async () => {
    const allowed = await issuesOf({
      ...DSL_COMPONENT_FILES,
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./src/*'] } } }),
      'src/commons/marker.ts': "export const MARKER = 'm';\n",
      'src/dsl-components/Hello.tsx': "import { createElement } from 'react';\nimport { Badge } from '@wadeck-app/dsl-ui/dist/components/display/Badge.js';\nimport { MARKER } from '@/commons/marker.js';\ninterface HelloProps { who: string }\n/** @registryCategory atomic */\nexport function Hello({ who }: HelloProps) { return createElement(Badge, { label: MARKER + who }); }\n",
    });
    expect(allowed).toEqual([]);
    await expect(issuesOf({ ...DSL_COMPONENT_FILES, 'tsconfig.json': '{ "compilerOptions": ' })).rejects.toThrow(/tsconfig\.json.*paths/);
  });

  // LAYOUT-6: the "imports" map of package.json ("#folder/*.js") is followed like the tsconfig paths.
  describe('package.json imports ("#" specifiers)', () => {
    const pkg = (imports: unknown): string => JSON.stringify({ name: 'tiny', files: ['dist-module'], imports });
    const FORK_IMPORT = FORK.replace('export function', "import { x } from '#dsl-components/Hello.js';\nexport const y = x;\nexport function");

    it('refuses a layer violation through a conditions object (source, then default)', async () => {
      const issue = only(
        await issuesOf({
          ...DSL_COMPONENT_FILES,
          'package.json': pkg({ '#dsl-components/*.js': { default: './dist/dsl-components/*.js', source: './src/dsl-components/*.tsx' } }),
          'src/dsl-forks/Fork.tsx': FORK_IMPORT,
        }),
        'src/dsl-forks/Fork.tsx',
      );
      expect(issue.problem).toContain('src/dsl-forks must not import from src/dsl-components ("#dsl-components/Hello.js")');
    });

    it('refuses a layer violation through a plain string target and an exact key', async () => {
      const star = await issuesOf({ ...DSL_COMPONENT_FILES, 'package.json': pkg({ '#dsl-components/*.js': './src/dsl-components/*.tsx' }), 'src/dsl-forks/Fork.tsx': FORK_IMPORT });
      expect(only(star, 'src/dsl-forks/Fork.tsx').problem).toContain('must not import from src/dsl-components');
      const exact = await issuesOf({
        ...DSL_COMPONENT_FILES,
        'package.json': pkg({ '#hello': './src/dsl-components/Hello.tsx' }),
        'src/dsl-forks/Fork.tsx': FORK_IMPORT.replace('#dsl-components/Hello.js', '#hello'),
      });
      expect(only(exact, 'src/dsl-forks/Fork.tsx').problem).toContain('must not import from src/dsl-components ("#hello")');
    });

    it('accepts a "#" import between allowed folders, and an exact key does not match a longer specifier', async () => {
      const allowed = await issuesOf({
        ...DSL_COMPONENT_FILES,
        'package.json': pkg({ '#commons/*.js': { source: './src/commons/*.ts', default: './dist/commons/*.js' } }),
        'src/commons/marker.ts': "export const MARKER = 'm';\n",
        'src/dsl-components/Hello.tsx': "import { createElement } from 'react';\nimport { Badge } from '@wadeck-app/dsl-ui/dist/components/display/Badge.js';\nimport { MARKER } from '#commons/marker.js';\ninterface HelloProps { who: string }\n/** @registryCategory atomic */\nexport function Hello({ who }: HelloProps) { return createElement(Badge, { label: MARKER + who }); }\n",
      });
      expect(allowed).toEqual([]);
    });

    it('applies the React and Node rules to the "#" imports of a folder as to any other', async () => {
      const issues = await issuesOf({
        'package.json': pkg({ '#commons/*.js': './src/commons/*.ts' }),
        'src/commons/greeting.ts': "import { GREETING } from '#commons/other.js';\nimport fs from 'node:fs';\nexport const x = [GREETING, fs];\n",
        'src/commons/other.ts': "export const GREETING = 'hi';\n",
      });
      expect(only(issues, 'src/commons/greeting.ts').problem).toContain('node:fs');
    });

    it('fails loudly, naming package.json and the fix, on a malformed imports map', async () => {
      const files = { ...DSL_COMPONENT_FILES, 'src/dsl-forks/Fork.tsx': FORK_IMPORT };
      await expect(issuesOf({ ...files, 'package.json': pkg(['#a']) })).rejects.toThrow(/"imports" of .*package\.json must be an object/s);
      await expect(issuesOf({ ...files, 'package.json': pkg({ 'commons/*.js': './src/commons/*.ts' }) })).rejects.toThrow(/"commons\/\*\.js" in the "imports" of .*package\.json must start with "#"/s);
      await expect(issuesOf({ ...files, 'package.json': pkg({ '#commons/*.js': 3 }) })).rejects.toThrow(/"#commons\/\*\.js" in the "imports" of .*package\.json/s);
      await expect(issuesOf({ ...files, 'package.json': pkg({ '#commons/*.js': { node: './src/commons/*.ts' } }) })).rejects.toThrow(/"#commons\/\*\.js" in the "imports" of .*package\.json.*"source".*"default"/s);
      await expect(issuesOf({ ...files, 'package.json': pkg({ '#commons/*.js': { source: 4 } }) })).rejects.toThrow(/"#commons\/\*\.js" in the "imports" of .*package\.json/s);
    });
  });

  it('still refuses a fork that imports the backend', async () => {
    const issues = await issuesOf({
      ...DSL_COMPONENT_FILES,
      'src/dsl-forks/Fork.tsx': FORK.replace('export function', "import { b } from '../backend/index.js';\nexport const y = b;\nexport function"),
    });
    expect(only(issues, 'src/dsl-forks/Fork.tsx').problem).toContain('src/dsl-forks must not import from src/backend');
  });
});

describe('checkModule: markdown files', () => {
  it('accepts any .md file in src and in every source folder, and still refuses other loose files', async () => {
    const readmes = ['src/README.md', 'src/backend/README.md', 'src/dsl-views/README.md', 'src/dsl-components/README.md', 'src/dsl-scenarios/README.md', 'src/commons/README.md', 'src/dsl-views/sub/README.md'];
    const issues = await issuesOf(Object.fromEntries(readmes.map((file) => [file, '# Folder\n'])));
    expect(issues.filter((i) => i.file.endsWith('README.md'))).toEqual([]);
    const notes = await issuesOf({ 'src/NOTES.md': '# x\n', 'src/dsl-views/NOTES.md': '# x\n', 'src/backend/design/decisions.md': '# x\n' });
    expect(notes.filter((i) => i.file.endsWith('.md'))).toEqual([]);
    const other = await issuesOf({ 'src/notes.txt': 'x\n', 'src/dsl-views/notes.txt': 'x\n' });
    expect(other.some((i) => i.file === 'src/notes.txt' && /not allowed directly under src/.test(i.problem))).toBe(true);
    expect(other.some((i) => i.file === 'src/dsl-views/notes.txt' && /only .yaml/.test(i.problem))).toBe(true);
  });
});
