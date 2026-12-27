import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { packageModule, parsePackageArgs, resolveVersion, validatePackagedOutput } from './package.js';
import { validateManifestFile } from './common/validate.js';
import { CLI_VERSION } from './cliVersion.js';
import { BASE_MANIFEST, DSL_COMPONENT_FILES, makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];

function track(dir: string): string {
  dirs.push(dir);
  return dir;
}

function module_(overrides: Record<string, string | null> = {}): string {
  return track(makeModule(overrides));
}

function outDir(): string {
  return path.join(track(fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-out-'))), 'dist-module');
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

function read(out: string, rel: string): string {
  const file = path.join(out, rel);
  if (!fs.existsSync(file)) {
    throw new Error(`expected output file ${file} to exist; output has: ${listAll(out).join(', ')}`);
  }
  return fs.readFileSync(file, 'utf8');
}

function listAll(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
    .sort();
}

describe('resolveVersion', () => {
  it('prefers --version over BUNDLE_VERSION', () => {
    expect(resolveVersion('1.2.3', { BUNDLE_VERSION: '9.9.9' })).toBe('1.2.3');
  });

  it('falls back to BUNDLE_VERSION', () => {
    expect(resolveVersion(undefined, { BUNDLE_VERSION: '2026.10.18-001' })).toBe('2026.10.18-001');
  });

  it('fails with an actionable error when neither is set, or when they are blank', () => {
    expect(() => resolveVersion(undefined, {})).toThrow(/--version.*BUNDLE_VERSION/s);
    expect(() => resolveVersion(undefined, { BUNDLE_VERSION: '  ' })).toThrow(/BUNDLE_VERSION/);
    expect(() => resolveVersion('', {})).toThrow(/--version/);
  });
});

describe('parsePackageArgs', () => {
  it('reads --out and --version', () => {
    expect(parsePackageArgs(['--out', 'build', '--version', '1.0.0'])).toEqual({ out: 'build', version: '1.0.0' });
    expect(parsePackageArgs([])).toEqual({ out: undefined, version: undefined });
  });

  it('rejects a missing value and an unknown flag', () => {
    expect(() => parsePackageArgs(['--out'])).toThrow(/--out needs a value/);
    expect(() => parsePackageArgs(['--version', '--out', 'x'])).toThrow(/--version needs a value/);
    expect(() => parsePackageArgs(['--outt', 'x'])).toThrow(/Unknown option "--outt"/);
  });
});

describe('packageModule: backend', () => {
  it('writes a CJS bundle with the footer, a sourcemap, no minification, tree-shaken', async () => {
    const dir = module_({
      'src/backend/index.ts':
        "import { GREETING } from '../commons/greeting.js';\n" +
        'function computeGreetingForTest(): string {\n  return GREETING;\n}\n' +
        "export default function (ctx: { registerRoute: (m: string, p: string, h: (r: unknown, reply: { send: (b: unknown) => void }) => void) => void }): void {\n" +
        "  ctx.registerRoute('GET', '/ping', (_req, reply) => reply.send({ greeting: computeGreetingForTest() }));\n" +
        '}\n',
      'src/commons/greeting.ts': "export const GREETING = 'hello';\nexport const NEVER_USED = 'zzz-unused-marker';\n",
    });
    const out = outDir();
    await packageModule({ moduleDir: dir, outDir: out, version: '1.2.3' });

    const backend = read(out, 'api-backend/backend.cjs');
    expect(backend).toContain('module.exports = module.exports.default;');
    expect(backend).toContain('computeGreetingForTest');
    expect(backend.split('\n').length).toBeGreaterThan(5);
    expect(backend).not.toContain('zzz-unused-marker');
    expect(backend).toContain('"hello"');
    expect(read(out, 'api-backend/backend.cjs.map')).toContain('"sources"');
  });

  it('turns a bundling failure into an error naming the file and the missing import', async () => {
    const dir = module_({ 'src/backend/index.ts': "import 'does-not-exist-pkg';\nexport default function () {}\n" });
    await expect(packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' })).rejects.toThrow(
      /src[\\/]backend[\\/]index\.ts.*does-not-exist-pkg|does-not-exist-pkg.*src[\\/]backend[\\/]index\.ts/s,
    );
  });
});

describe('packageModule: output manifest and views', () => {
  it('stamps the version and rewrites the backend and view paths; the result is a valid output manifest', async () => {
    const dir = module_();
    const out = outDir();
    const result = await packageModule({ moduleDir: dir, outDir: out, version: '2026.10.18-001' });

    expect(result.manifestPath).toBe(path.join(out, 'manifest.json'));
    const validated = validateManifestFile(path.join(out, 'manifest.json'));
    if (!validated.ok) {
      throw new Error(validated.message);
    }
    expect(validated.manifest).toMatchObject({
      id: 'tiny',
      version: '2026.10.18-001',
      backendEntryPath: './api-backend/backend.cjs',
    });
    expect(validated.manifest.extensionPoints[0]!.view).toEqual({ type: 'path', value: './dsl-frontend/home.json' });
    expect(validated.manifest.dslLib).toBeUndefined();
  });

  describe('csrf', () => {
    it('copies the csrf route of the source manifest to the packaged one', async () => {
      const out = outDir();
      const dir = module_({ 'manifest.json': JSON.stringify({ ...BASE_MANIFEST, csrf: { route: '/csrf' } }) });
      await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json')).csrf).toEqual({ route: '/csrf' });
    });
  });

  describe('showInNav', () => {
    const withShowInNav = (value: unknown) => module_({ 'manifest.json': JSON.stringify({ ...BASE_MANIFEST, showInNav: value }) });

    it('copies showInNav: false to the packaged manifest, and the result is a valid output manifest', async () => {
      const out = outDir();
      await packageModule({ moduleDir: withShowInNav(false), outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json'))).toMatchObject({ id: 'tiny', showInNav: false });
      const validated = validateManifestFile(path.join(out, 'manifest.json'));
      if (!validated.ok) {
        throw new Error(validated.message);
      }
      expect(validated.manifest.showInNav).toBe(false);
    });

    it('copies an explicit true too', async () => {
      const out = outDir();
      await packageModule({ moduleDir: withShowInNav(true), outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json')).showInNav).toBe(true);
    });

    it('writes no showInNav when the source has none (absent means listed)', async () => {
      const out = outDir();
      await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json'))).not.toHaveProperty('showInNav');
    });

    it('refuses a value that is not a boolean (a "false" string would otherwise look like it works), naming the field', async () => {
      await expect(packageModule({ moduleDir: withShowInNav('false'), outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/showInNav/);
    });
  });

  describe('widget size', () => {
    it('keeps width and height of a dashboard widget in the packaged manifest', async () => {
      const manifest = { id: 'tiny', extensionPoints: [{ kind: 'widget', slot: 'dashboard', width: 3, height: 2, view: { type: 'path', value: './src/dsl-views/home.yaml' } }] };
      const out = outDir();
      await packageModule({ moduleDir: module_({ 'manifest.json': JSON.stringify(manifest) }), outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json')).extensionPoints[0]).toMatchObject({ width: 3, height: 2 });
    });

    it('refuses a size outside the range, naming the field', async () => {
      const manifest = { id: 'tiny', extensionPoints: [{ kind: 'widget', slot: 'dashboard', width: 13, view: { type: 'path', value: './src/dsl-views/home.yaml' } }] };
      await expect(packageModule({ moduleDir: module_({ 'manifest.json': JSON.stringify(manifest) }), outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/width/);
    });
  });

  describe('version that is not semver', () => {
    it('warns, because a module requiring this one could never match it, and still packages', async () => {
      const result = await packageModule({ moduleDir: module_(), outDir: outDir(), version: '2026.10.18-001' });
      expect(result.warnings).toEqual([expect.stringContaining('"2026.10.18-001" is not valid semver')]);
    });

    it('does not warn for a semver version, prerelease included', async () => {
      for (const version of ['1.2.3', '2026.10.19-5']) {
        const result = await packageModule({ moduleDir: module_(), outDir: outDir(), version });
        expect(result.warnings, version).toEqual([]);
      }
    });
  });

  describe('title', () => {
    const withTitle = (value: unknown) => module_({ 'manifest.json': JSON.stringify({ ...BASE_MANIFEST, title: value }) });

    it('copies the title to the packaged manifest, which stays valid', async () => {
      const out = outDir();
      await packageModule({ moduleDir: withTitle('Tiny module'), outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json'))).toMatchObject({ id: 'tiny', title: 'Tiny module' });
      const validated = validateManifestFile(path.join(out, 'manifest.json'));
      if (!validated.ok) {
        throw new Error(validated.message);
      }
      expect(validated.manifest.title).toBe('Tiny module');
    });

    it('writes no title when the source has none', async () => {
      const out = outDir();
      await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
      expect(JSON.parse(read(out, 'manifest.json'))).not.toHaveProperty('title');
    });

    it('refuses a blank title, naming the field', async () => {
      await expect(packageModule({ moduleDir: withTitle('  '), outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/title/);
    });
  });

  it('re-emits the view compact and parsed (YAML in, JSON out)', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
    expect(read(out, 'dsl-frontend/home.json')).toBe(JSON.stringify({ $type: 'Badge', label: 'hi' }));
  });

  it('keeps inline views as they are and emits no dsl-frontend folder when no view is a file', async () => {
    const manifest = JSON.stringify({
      ...BASE_MANIFEST,
      extensionPoints: [{ kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Badge', label: 'x' } } }],
    });
    const out = outDir();
    const result = await packageModule({ moduleDir: module_({ 'manifest.json': manifest, 'src/dsl-views/home.yaml': null }), outDir: out, version: '1.0.0' });
    expect(result.warnings).toEqual([]);
    expect(fs.existsSync(path.join(out, 'dsl-frontend'))).toBe(false);
  });

  it('emits only the referenced views and warns about the others, naming each file', async () => {
    const out = outDir();
    const result = await packageModule({
      moduleDir: module_({ 'src/dsl-views/orphan.yaml': '$type: Badge\n', 'src/dsl-views/sub/deep-orphan.json': '{}' }),
      outDir: out,
      version: '1.0.0',
    });
    expect(listAll(out).filter((f) => f.startsWith('dsl-frontend/'))).toEqual(['dsl-frontend/home.json']);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings.join('\n')).toContain('src/dsl-views/orphan.yaml');
    expect(result.warnings.join('\n')).toContain('src/dsl-views/sub/deep-orphan.json');
    expect(result.warnings[0]).toMatch(/not referenced/);
  });

  it('packages a module with .md files in src and in the views folder, with no warning and no .md file in the output', async () => {
    const out = outDir();
    const result = await packageModule({
      moduleDir: module_({ 'src/README.md': '# src\n', 'src/dsl-views/README.md': '# views\n', 'src/backend/README.md': '# backend\n', 'src/dsl-views/notes.md': '# notes\n' }),
      outDir: out,
      version: '1.0.0',
    });
    expect(result.warnings).toEqual([]);
    expect(listAll(out).filter((f) => f.endsWith('.md'))).toEqual([]);
  });

  it('refuses, naming file and node, a built-in container that uses "children:" instead of "items:" (it would render blank): the views are compiled by check', async () => {
    const view = '$type: VerticalStack\nitems:\n  - $type: Card\n    children:\n      - $type: Badge\n        label: x\n';
    const failure = await packageModule({ moduleDir: module_({ 'src/dsl-views/home.yaml': view }), outDir: outDir(), version: '1.0.0' }).then(
      () => undefined,
      getErrorMessage,
    );
    expect(failure).toContain('src/dsl-views/home.yaml');
    expect(failure).toContain('$.items[0]');
    expect(failure).toContain('Card');
    expect(failure).toContain('"items"');
  });

  it('refuses an inline view too, and not "items:" or a dsl-lib component', async () => {
    const inline = (value: unknown): string =>
      JSON.stringify({ ...BASE_MANIFEST, extensionPoints: [{ kind: 'widget', slot: 'dashboard', view: { type: 'inline', value } }] });
    const bad = await packageModule({
      moduleDir: module_({ 'manifest.json': inline({ $type: 'Card', children: [] }), 'src/dsl-views/home.yaml': null }),
      outDir: outDir(),
      version: '1.0.0',
    }).then(
      () => undefined,
      getErrorMessage,
    );
    expect(bad).toContain('extensionPoints[0] (inline view)');
    const fine = await packageModule({
      moduleDir: module_({
        'manifest.json': inline({ $type: 'VerticalStack', items: [{ $type: 'FieldWrapper', items: [{ $type: 'Badge', label: 'x' }] }, { $type: 'tiny:Custom', children: [] }] }),
        'src/dsl-views/home.yaml': null,
      }),
      outDir: outDir(),
      version: '1.0.0',
    });
    // A type of the module's own that no known keys can judge is said, never skipped silently (the module here has no components with known keys).
    expect(fine.warnings).toHaveLength(1);
    expect(fine.warnings[0]).toContain('tiny:Custom');
  });

  it('keeps nested view folders and emits a view referenced twice once', async () => {
    const manifest = JSON.stringify({
      ...BASE_MANIFEST,
      extensionPoints: [
        { kind: 'page', slot: 'nav', label: 'A', view: { type: 'path', value: './src/dsl-views/sub/a.yaml' } },
        { kind: 'widget', slot: 'dashboard', view: { type: 'path', value: './src/dsl-views/sub/a.yaml' } },
      ],
    });
    const out = outDir();
    await packageModule({
      moduleDir: module_({ 'manifest.json': manifest, 'src/dsl-views/home.yaml': null, 'src/dsl-views/sub/a.yaml': '$type: Badge\n' }),
      outDir: out,
      version: '1.0.0',
    });
    const parsed = JSON.parse(read(out, 'manifest.json')) as { extensionPoints: Array<{ view: { value: string } }> };
    expect(parsed.extensionPoints.map((e) => e.view.value)).toEqual(['./dsl-frontend/sub/a.json', './dsl-frontend/sub/a.json']);
  });

  it('refuses two referenced views that would be emitted to the same file', async () => {
    const manifest = JSON.stringify({
      ...BASE_MANIFEST,
      extensionPoints: [
        { kind: 'page', slot: 'nav', label: 'A', view: { type: 'path', value: './src/dsl-views/a.yaml' } },
        { kind: 'widget', slot: 'dashboard', view: { type: 'path', value: './src/dsl-views/a.json' } },
      ],
    });
    const dir = module_({ 'manifest.json': manifest, 'src/dsl-views/home.yaml': null, 'src/dsl-views/a.yaml': '$type: Badge\n', 'src/dsl-views/a.json': '{"$type":"Badge"}' });
    await expect(packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/a\.yaml.*a\.json.*dsl-frontend\/a\.json/s);
  });
});

describe('packageModule: dsl-lib', () => {
  it('builds src/dsl-components into a minified, tree-shaken esm entry that reads the shared singletons from the shell', async () => {
    const out = outDir();
    const dir = module_(DSL_COMPONENT_FILES);
    await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0' });

    const entry = read(out, 'dsl-lib/entries.mjs');
    expect(entry).toContain('__APP_CORE_SHARED__');
    expect(entry).toContain('@wadeck-app/dsl-ui');
    expect(entry).not.toContain('never referenced');
    expect(entry).toMatch(/export\s*\{/);
    expect(entry.trim().split('\n').length).toBeLessThanOrEqual(3);

    const manifest = JSON.parse(read(out, 'manifest.json')) as { dslLib: Record<string, unknown> };
    expect(manifest.dslLib).toEqual({ entry: './dsl-lib/entries.mjs', shared: { react: '^19' } });
  });

  it('writes the known keys of the lib next to its entries: computed from the components of the module, plus the ones of a package its components import', async () => {
    const out = outDir();
    const own = { Hello: { knownKeys: ['who'], category: 'atomic' } };
    const theirs = { Gauge: { knownKeys: ['value'], category: 'atomic', tags: [] } };
    const dir = module_({
      ...DSL_COMPONENT_FILES,
      'src/dsl-components/Gauge.ts': "import type {} from 'some-lib';\n",
      'node_modules/some-lib/package.json': JSON.stringify({ name: 'some-lib' }),
      'node_modules/some-lib/src/generated/known-keys.json': JSON.stringify(theirs),
    });
    await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0' });
    expect(JSON.parse(read(out, 'dsl-lib/known-keys.json'))).toEqual({ ...own, ...theirs });
  });

  it('writes the computed known keys with no committed file, and from the components, not from a stale one', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(DSL_COMPONENT_FILES), outDir: out, version: '1.0.0' });
    expect(JSON.parse(read(out, 'dsl-lib/known-keys.json'))).toEqual({ Hello: { knownKeys: ['who'], category: 'atomic' } });
  });

  it('refuses to package components whose keys cannot be computed (no @registryCategory)', async () => {
    const untagged = { 'src/dsl-components/Hello.tsx': 'export function Hello({ who }: { who: string }) { return <div>{who}</div>; }\n' };
    await expect(packageModule({ moduleDir: module_({ ...DSL_COMPONENT_FILES, ...untagged }), outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/registryCategory/);
  });

  it('ships src/dsl-components/style.css without the rules the shell sheet already has, and declares it', async () => {
    const out = outDir();
    const css = '.flex{display:flex}\n.hello { color: red; }\n';
    const result = await packageModule({ moduleDir: module_({ ...DSL_COMPONENT_FILES, 'src/dsl-components/style.css': css }), outDir: out, version: '1.0.0', shellCss: '.flex{display:flex}' });
    expect(read(out, 'dsl-lib/style.css')).toMatch(/^@layer tw-base, tw-state[^;]*;\s*@layer tw-base\.module \{\s*\.hello \{ color: red; \}\s*\}/);
    expect(result.sheet).toEqual({ removed: 1, kept: 1 });
    const manifest = JSON.parse(read(out, 'manifest.json')) as { dslLib: { css: string } };
    expect(manifest.dslLib.css).toBe('./dsl-lib/style.css');
  });

  it('ships no stylesheet, and declares none, when the shell has every rule of it', async () => {
    const out = outDir();
    const result = await packageModule({ moduleDir: module_({ ...DSL_COMPONENT_FILES, 'src/dsl-components/style.css': '.flex{display:flex}' }), outDir: out, version: '1.0.0', shellCss: '.flex { display: flex; }' });
    expect(fs.existsSync(path.join(out, 'dsl-lib/style.css'))).toBe(false);
    expect(result.sheet).toEqual({ removed: 1, kept: 0 });
    const manifest = JSON.parse(read(out, 'manifest.json')) as { dslLib: { css?: string } };
    expect(manifest.dslLib.css).toBeUndefined();
  });

  it('refuses a stylesheet it cannot read, naming the file', async () => {
    await expect(packageModule({ moduleDir: module_({ ...DSL_COMPONENT_FILES, 'src/dsl-components/style.css': '.a {' }), outDir: outDir(), version: '1.0.0', shellCss: '' })).rejects.toThrow(/src\/dsl-components\/style\.css/);
  });

  it('bundles a component that imports through a tsconfig "paths" alias (@/* -> src/*)', async () => {
    const out = outDir();
    const dir = module_({
      ...DSL_COMPONENT_FILES,
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./src/*'] } } }),
      'src/commons/marker.ts': "export const MARKER = 'alias-marker-7f3a';\n",
      'src/dsl-components/Hello.tsx': "import { createElement } from 'react';\nimport { Badge } from '@wadeck-app/dsl-ui/dist/components/display/Badge.js';\nimport { MARKER } from '@/commons/marker.js';\ninterface HelloProps { who: string }\n/** @registryCategory atomic */\nexport function Hello({ who }: HelloProps) { return createElement(Badge, { label: MARKER + who }); }\n",
    });
    await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0', shellCss: '' });
    const bundle = read(out, 'dsl-lib/entries.mjs');
    expect(bundle).toContain('alias-marker-7f3a');
    expect(bundle).not.toContain('@/commons');
  });

  // LAYOUT-6: package.json "imports" with a "source" condition (the dist target does not exist in a noEmit module).
  it('bundles a component that imports through package.json "imports" (source before default), and a backend that does the same', async () => {
    const out = outDir();
    const dir = module_({
      ...DSL_COMPONENT_FILES,
      'package.json': JSON.stringify({
        name: 'tiny',
        files: ['dist-module'],
        imports: {
          '#commons/*.js': { source: './src/commons/*.ts', default: './dist/commons/*.js' },
          '#plain': './src/commons/plain.ts',
        },
      }),
      'src/commons/marker.ts': "export const MARKER = 'imports-marker-4c1d';\n",
      'src/commons/plain.ts': "export const PLAIN = 'imports-plain-9e2b';\n",
      'src/backend/index.ts': "import { MARKER } from '#commons/marker.js';\nexport default function (): void { void MARKER; }\n",
      'src/dsl-components/Hello.tsx': "import { createElement } from 'react';\nimport { Badge } from '@wadeck-app/dsl-ui/dist/components/display/Badge.js';\nimport { MARKER } from '#commons/marker.js';\nimport { PLAIN } from '#plain';\ninterface HelloProps { who: string }\n/** @registryCategory atomic */\nexport function Hello({ who }: HelloProps) { return createElement(Badge, { label: MARKER + PLAIN + who }); }\n",
    });
    await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0', shellCss: '' });
    const lib = read(out, 'dsl-lib/entries.mjs');
    expect(lib).toContain('imports-marker-4c1d');
    expect(lib).toContain('imports-plain-9e2b');
    expect(lib).not.toContain('#commons');
    expect(read(out, 'api-backend/backend.cjs')).toContain('imports-marker-4c1d');
  });

  it('emits no dsl-lib folder for a module without dslLib', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
    expect(fs.existsSync(path.join(out, 'dsl-lib'))).toBe(false);
  });
});

describe('packageModule: safety', () => {
  it('runs check first and fails with every issue, writing nothing', async () => {
    const dir = module_({ '.gitignore': null, 'notes.txt': 'x' });
    const out = outDir();
    const error = await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0' }).then(
      () => {
        throw new Error('expected packageModule to reject');
      },
      (err: Error) => err,
    );
    const message = getErrorMessage(error);
    expect(message).toContain('.gitignore');
    expect(message).toContain('notes.txt');
    expect(message).toContain('Fix:');
    expect(fs.existsSync(out)).toBe(false);
  });

  it('replaces a previous output instead of merging into it', async () => {
    const out = outDir();
    fs.mkdirSync(path.join(out, 'dsl-frontend'), { recursive: true });
    fs.writeFileSync(path.join(out, 'dsl-frontend', 'stale.json'), '{}');
    await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
    expect(fs.existsSync(path.join(out, 'dsl-frontend', 'stale.json'))).toBe(false);
  });

  it('refuses an output folder that is the module, inside src, or an ancestor of the module', async () => {
    const dir = module_();
    for (const bad of [dir, path.join(dir, 'src'), path.join(dir, 'src', 'backend', 'nested'), path.dirname(dir)]) {
      await expect(packageModule({ moduleDir: dir, outDir: bad, version: '1.0.0' }), bad).rejects.toThrow(/output folder/);
    }
    expect(fs.existsSync(path.join(dir, 'src', 'backend', 'index.ts'))).toBe(true);
  });
});

describe('validatePackagedOutput', () => {
  function writeOut(manifest: unknown, files: string[] = []): string {
    const out = track(fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-validate-out-')));
    fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest));
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
      fs.writeFileSync(path.join(out, rel), 'x');
    }
    return out;
  }

  const base = {
    id: 'tiny',
    version: '1.0.0',
    backendEntryPath: './api-backend/backend.cjs',
    extensionPoints: [{ kind: 'page', slot: 'nav', view: { type: 'path', value: './dsl-frontend/home.json' } }],
  };

  it('accepts a complete output', () => {
    expect(() => validatePackagedOutput(writeOut(base, ['api-backend/backend.cjs', 'dsl-frontend/home.json']))).not.toThrow();
  });

  it('names a missing backend, view, dsl-lib entry or css', () => {
    const withLib = { ...base, dslLib: { entry: './dsl-lib/entries.mjs', css: './dsl-lib/style.css', shared: {} } };
    expect(() => validatePackagedOutput(writeOut(base, ['dsl-frontend/home.json']))).toThrow(/api-backend[\\/]backend\.cjs/);
    expect(() => validatePackagedOutput(writeOut(base, ['api-backend/backend.cjs']))).toThrow(/dsl-frontend[\\/]home\.json/);
    expect(() => validatePackagedOutput(writeOut(withLib, ['api-backend/backend.cjs', 'dsl-frontend/home.json', 'dsl-lib/style.css']))).toThrow(/entries\.mjs/);
    expect(() => validatePackagedOutput(writeOut(withLib, ['api-backend/backend.cjs', 'dsl-frontend/home.json', 'dsl-lib/entries.mjs']))).toThrow(/style\.css/);
  });

  it('refuses a path that resolves outside the output folder', () => {
    const outside = { ...base, backendEntryPath: '../escaped.cjs' };
    expect(() => validatePackagedOutput(writeOut(outside, ['api-backend/backend.cjs']))).toThrow(/escaped\.cjs.*outside/s);
  });

  it('reports an invalid manifest with the validation details', () => {
    expect(() => validatePackagedOutput(writeOut({ version: '1.0.0' }))).toThrow(/failed manifest validation/);
  });
});

describe('packageModule: lifecycle hooks', () => {
  const hookFile = 'export default async function (ctx: { dataDir: string }): Promise<void> {\n  void ctx.dataDir;\n}\n';
  const files = {
    'manifest.json': JSON.stringify({ ...BASE_MANIFEST, lifecycle: { teardown: './src/backend/teardown.ts', migrate: './src/backend/migrate.ts' } }),
    'src/backend/teardown.ts': hookFile,
    'src/backend/migrate.ts': hookFile,
  };

  it('bundles each hook like the backend (CJS, footer, sourcemap) and rewrites the manifest paths', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(files), outDir: out, version: '1.0.0' });

    for (const hook of ['teardown', 'migrate']) {
      expect(read(out, `api-backend/${hook}.cjs`)).toContain('module.exports = module.exports.default;');
      expect(read(out, `api-backend/${hook}.cjs.map`)).toContain('"sources"');
    }
    const manifest = JSON.parse(read(out, 'manifest.json')) as { lifecycle: unknown };
    expect(manifest.lifecycle).toEqual({ teardown: './api-backend/teardown.cjs', migrate: './api-backend/migrate.cjs' });
  });

  it('emits no lifecycle block and no hook file for a module without hooks', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_(), outDir: out, version: '1.0.0' });
    expect(JSON.parse(read(out, 'manifest.json'))).not.toHaveProperty('lifecycle');
    expect(listAll(out).filter((f) => /teardown|migrate/.test(f))).toEqual([]);
  });

  it('fails in check, writing nothing, when a declared hook file is missing', async () => {
    const out = outDir();
    await expect(packageModule({ moduleDir: module_({ ...files, 'src/backend/migrate.ts': null }), outDir: out, version: '1.0.0' })).rejects.toThrow(/src\/backend\/migrate\.ts.*lifecycle\.migrate/s);
    expect(fs.existsSync(out)).toBe(false);
  });

  it('the output validation names a hook file missing from the output', () => {
    const outPath = track(fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-hook-out-')));
    fs.mkdirSync(path.join(outPath, 'api-backend'));
    fs.writeFileSync(path.join(outPath, 'api-backend', 'backend.cjs'), 'x');
    fs.writeFileSync(
      path.join(outPath, 'manifest.json'),
      JSON.stringify({
        id: 'tiny',
        version: '1.0.0',
        backendEntryPath: './api-backend/backend.cjs',
        lifecycle: { teardown: './api-backend/teardown.cjs' },
        extensionPoints: [{ kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Badge' } } }],
      }),
    );
    expect(() => validatePackagedOutput(outPath)).toThrow(/lifecycle\.teardown.*teardown\.cjs.*does not exist/s);
  });
});

// The shell refuses a bundle whose manifest does not say which app-core-cli checked it and that no finding of the layer rules remains
// (server/src/checker/checkerGate.ts): `package` writes that record, as the last thing, from the CLI that ran the check.
describe('packageModule writes the checker record', () => {
  it('records the version of the CLI that checked the module and no finding of the layer rules', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_({}), outDir: out, version: '1.2.3', cliVersion: '2026.12.11-400-abcdef01' });
    const manifest = JSON.parse(read(out, 'manifest.json')) as { checked?: unknown };
    expect(manifest.checked).toEqual({ cli: '2026.12.11-400-abcdef01', layerFindings: 0 });
  });

  it('records the version of this CLI when none is given', async () => {
    const out = outDir();
    await packageModule({ moduleDir: module_({}), outDir: out, version: '1.2.3' });
    expect((JSON.parse(read(out, 'manifest.json')) as { checked?: { cli?: unknown } }).checked?.cli).toBe(CLI_VERSION);
  });
});

// A fork lives in src/dsl-forks, outside src/dsl-components: the lib bundles it through the imports of the business components.
describe('packageModule bundles the forks of src/dsl-forks', () => {
  it('puts a fork imported by the components into the entries of the lib', async () => {
    const out = outDir();
    const dir = module_({
      ...DSL_COMPONENT_FILES,
      'src/dsl-forks/Fork.tsx': "/**\n * @fork\n * @upstream none\n * @lacks nothing in dsl-ui draws this diagram\n * @considered Text\n */\nexport const FORK_MARKER = 'zz-fork-in-the-bundle';\n",
      'src/dsl-components/index.ts': "import { Hello } from './Hello.js';\nimport { FORK_MARKER } from '../dsl-forks/Fork.js';\nexport default [{ name: 'Hello', component: Hello, tag: FORK_MARKER }];\n",
    });
    await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0' });
    expect(read(out, 'dsl-lib/entries.mjs')).toContain('zz-fork-in-the-bundle');
  });
});
