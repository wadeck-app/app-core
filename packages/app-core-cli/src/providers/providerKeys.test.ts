import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from '#check/check.js';
import { loadProviderKeys, typesByModule } from './providerKeys.js';
import { loadViewCheckContext, viewProblems } from '#check/views/viewDiagnostics.js';
import { BASE_MANIFEST, makeModule, removeModule } from '#test-helpers/makeModule.js';

const SHELL = ['AbExperimentsContext', 'HeaderActionsContext', 'RouterContext', 'ToastContext', 'UrlParamContext'];
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

// A packaged provider "prov": dist-module/manifest.json, and (when `keys` is not null) dsl-lib/known-keys.json as `package` writes it (names without the prefix).
function fakeProvider(keys: string | null = JSON.stringify({ Gauge: { knownKeys: ['value'], category: 'atomic' } })): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-prov-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'dist-module', 'dsl-lib'), { recursive: true });
  const manifest = { id: 'prov', version: '1.0.0', backendEntryPath: './api-backend/backend.cjs', extensionPoints: [{ kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Badge', label: 'p' } } }] };
  fs.writeFileSync(path.join(dir, 'dist-module', 'manifest.json'), JSON.stringify(manifest));
  if (keys !== null) {
    fs.writeFileSync(path.join(dir, 'dist-module', 'dsl-lib', 'known-keys.json'), keys);
  }
  return dir;
}

async function check(view: string, deps: { requires?: string[]; optionalRequires?: string[] }, links: Record<string, string> = {}) {
  const manifest = {
    ...BASE_MANIFEST,
    ...(deps.requires === undefined ? {} : { requires: Object.fromEntries(deps.requires.map((id) => [id, '^1.0.0'])) }),
    ...(deps.optionalRequires === undefined ? {} : { optionalRequires: Object.fromEntries(deps.optionalRequires.map((id) => [id, '^1.0.0'])) }),
  };
  const dir = makeModule({ 'manifest.json': JSON.stringify(manifest), 'src/dsl-views/home.yaml': view });
  dirs.push(dir);
  const result = await checkModule(dir, { viewCheck: { providedContexts: SHELL }, links });
  return { issues: result.issues.filter((i) => i.file === 'src/dsl-views/home.yaml'), warnings: result.warnings.join('\n') };
}

describe('loadProviderKeys', () => {
  it('prefixes the names with the provider id', () => {
    const dir = fakeProvider();
    const result = loadProviderKeys(dir, 'prov', { prov: dir });
    expect(result.ok ? Object.keys(result.keys) : result.why).toEqual(['prov:Gauge']);
  });

  it('says the provider was not found', () => {
    const result = loadProviderKeys(os.tmpdir(), 'nope', {});
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.why).toContain('"nope" was not found');
  });

  it('says the known-keys.json is missing', () => {
    const dir = fakeProvider(null);
    const result = loadProviderKeys(dir, 'prov', { prov: dir });
    expect(!result.ok && result.why).toContain('known-keys.json does not exist');
  });

  it('says the known-keys.json is not valid JSON', () => {
    const dir = fakeProvider('{ nope');
    const result = loadProviderKeys(dir, 'prov', { prov: dir });
    expect(!result.ok && result.why).toContain('not valid JSON');
  });
});

describe('typesByModule', () => {
  it('finds nested types, once each, by module', () => {
    const doc = { $type: 'Card', children: [{ $type: 'prov:Gauge' }, { $type: 'prov:Gauge' }, { slot: { $type: 'other:X' } }] };
    expect([...typesByModule(doc)]).toEqual([['prov', ['prov:Gauge']], ['other', ['other:X']]]);
  });
});

describe('viewProblems without dependency info', () => {
  it('leaves the types of other modules alone', () => {
    expect(viewProblems({ $type: 'other:Gauge' }, loadViewCheckContext())).toEqual([]);
  });
});

describe('check: components of the modules a module declares', () => {
  it('passes a valid type of a required provider', async () => {
    const dir = fakeProvider();
    const result = await check('$type: prov:Gauge\nvalue: 3\n', { requires: ['prov'] }, { prov: dir });
    expect(result.issues).toEqual([]);
  });

  it('judges an unknown key of a provider type, honouring --link', async () => {
    const dir = fakeProvider();
    const result = await check('$type: prov:Gauge\nvalue: 3\nvalu: 4\n', { optionalRequires: ['prov'] }, { prov: dir });
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.problem).toContain('valu');
  });

  it('judges an unknown type of a provider that has keys', async () => {
    const dir = fakeProvider();
    const result = await check('$type: prov:Gaugee\n', { requires: ['prov'] }, { prov: dir });
    expect(result.issues[0]?.problem).toContain('prov:Gaugee');
  });

  it('judges a nested provider type', async () => {
    const dir = fakeProvider();
    const result = await check('$type: Card\nitems:\n  - $type: prov:Gauge\n    valu: 1\n', { requires: ['prov'] }, { prov: dir });
    expect(result.issues.map((i) => i.problem).join('\n')).toContain('valu');
  });

  it('fails one finding naming the types when a required provider cannot be found', async () => {
    const result = await check('$type: Card\nchildren:\n  - $type: prov:Gauge\n  - $type: prov:Dial\n', { requires: ['prov'] });
    const found = result.issues.filter((i) => i.problem.includes('cannot be checked'));
    expect(found).toHaveLength(1);
    expect(found[0]?.problem).toContain('prov:Gauge, prov:Dial');
    expect(found[0]?.problem).toContain('"prov" was not found');
    expect(found[0]?.fix).toContain('--link prov=');
  });

  it('fails when a required provider was built without known-keys.json', async () => {
    const dir = fakeProvider(null);
    const result = await check('$type: prov:Gauge\n', { requires: ['prov'] }, { prov: dir });
    expect(result.issues[0]?.problem).toContain('known-keys.json does not exist');
  });

  it('only warns, naming the types, when an optional provider is absent', async () => {
    const result = await check('$type: prov:Gauge\n', { optionalRequires: ['prov'] });
    expect(result.issues).toEqual([]);
    expect(result.warnings).toContain('prov:Gauge');
    expect(result.warnings).toContain('not checked');
  });

  it('only warns when an optional provider has no known-keys.json', async () => {
    const dir = fakeProvider(null);
    const result = await check('$type: prov:Gauge\n', { optionalRequires: ['prov'] }, { prov: dir });
    expect(result.issues).toEqual([]);
    expect(result.warnings).toContain('known-keys.json does not exist');
  });

  it('fails a type of a module that is declared nowhere', async () => {
    const result = await check('$type: other:Gauge\n', {});
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.problem).toContain('does not declare');
    expect(result.issues[0]?.fix).toContain('requires');
  });
});
