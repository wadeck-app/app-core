import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import semver from 'semver';
import { foldRuleHints, localVersion, runInstallLocal } from './installLocal.js';
import { BASE_MANIFEST, DSL_COMPONENT_FILES, makeModule, removeModule } from '#test-helpers/makeModule.js';

type Mode = 'ok' | 'refuse' | 'reset';

interface Fake {
  port: number;
  posts: Array<{ url: string; body: { id: string; source: { type: string; path: string } }; token: string | undefined }>;
  mode: Mode;
  close: () => Promise<void>;
}

// A stand-in for a running app-core: records what is posted, and (as the real one) keeps the registry file of the config dir up to date.
async function startFake(configDir: string): Promise<Fake> {
  const fake: Fake = { port: 0, posts: [], mode: 'ok', close: async () => undefined };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => {
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ modules: [] }));
        return;
      }
      const body = JSON.parse(raw) as Fake['posts'][number]['body'];
      fake.posts.push({ url: req.url ?? '', body, token: req.headers['x-app-core-token'] as string | undefined });
      if (fake.mode === 'reset') {
        req.socket.destroy();
        return;
      }
      if (fake.mode === 'refuse') {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'shared package react is too old' }));
        return;
      }
      const file = path.join(configDir, 'modules', `${body.id}.json`);
      if (req.url === '/api/modules/unregister') {
        fs.rmSync(file, { force: true });
      } else {
        fs.writeFileSync(file, JSON.stringify({ id: body.id, source: body.source }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.port = (server.address() as net.AddressInfo).port;
  fake.close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  return fake;
}

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

const TOKEN = 'a'.repeat(64);
const PUBLISHED = path.join(os.tmpdir(), 'published', 'dist-module', 'manifest.json');
const dirs: string[] = [];
let fake: Fake | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

interface Setup {
  configDir: string;
  moduleDir: string;
  env: NodeJS.ProcessEnv;
}

async function setup(options: { published?: string | null; moduleOverrides?: Record<string, string | null> } = {}): Promise<Setup> {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-config-'));
  dirs.push(configDir);
  const moduleDir = makeModule(options.moduleOverrides);
  dirs.push(moduleDir);
  fs.writeFileSync(path.join(configDir, 'cli-token'), `${TOKEN}\n`);
  fs.mkdirSync(path.join(configDir, 'modules'));
  const published = options.published === undefined ? PUBLISHED : options.published;
  if (published !== null) {
    fs.writeFileSync(path.join(configDir, 'modules', 'tiny.json'), JSON.stringify({ id: 'tiny', source: { type: 'file', path: published } }));
  }
  fake = await startFake(configDir);
  return { configDir, moduleDir, env: { APP_CORE_CONFIG_DIR: configDir, APP_CORE_PORT: String(fake.port) } };
}

async function run(args: string[], env: NodeJS.ProcessEnv): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await runInstallLocal(args, { env, stdout: { write: (t) => (out += t) }, stderr: { write: (t) => (err += t) } });
  return { code, out, err };
}

const recordPath = (s: Setup): string => path.join(s.configDir, 'local-installs', 'tiny.json');
const readRecord = (s: Setup): Record<string, string> => JSON.parse(fs.readFileSync(recordPath(s), 'utf8')) as Record<string, string>;
const registeredPath = (s: Setup): string => (JSON.parse(fs.readFileSync(path.join(s.configDir, 'modules', 'tiny.json'), 'utf8')) as { source: { path: string } }).source.path;

describe('foldRuleHints', () => {
  it('folds the non-blocking rule hints into one line that names the command to list them, and keeps every other warning', () => {
    const out = foldRuleHints(['violations: rule a (3 findings)', 'something else', 'violations: rule b (1 finding)'], '/work/mod');
    expect(out).toEqual(['something else', '2 rule hints that do not block (a rule below error severity); list them with: app-core-cli check /work/mod']);
  });

  it('adds nothing when there is no rule hint', () => {
    expect(foldRuleHints(['only this'], '/work/mod')).toEqual(['only this']);
  });
});

describe('localVersion', () => {
  it('is UTC yyyyMMddHHmmss in a valid semver prerelease', () => {
    const v = localVersion(new Date('2026-12-20T09:08:07.123Z'));
    expect(v).toBe('0.0.0-local.20261220090807');
    expect(semver.valid(v)).toBe(v);
  });
});

describe('install-local', () => {
  it('packages, sends the absolute dist-module manifest with the token, records what it replaced, and says how to revert', async () => {
    const s = await setup();
    const { code, out } = await run([s.moduleDir, '--version', '1.2.3'], s.env);
    const expected = path.resolve(s.moduleDir, 'dist-module', 'manifest.json');
    expect(code).toBe(0);
    expect(fake?.posts).toEqual([{ url: '/api/modules/register', body: { id: 'tiny', source: { type: 'file', path: expected } }, token: TOKEN }]);
    const manifest = JSON.parse(fs.readFileSync(expected, 'utf8')) as { version: string; checked: { cli: string; layerFindings: number } };
    expect(manifest.version).toBe('1.2.3');
    expect(manifest.checked.layerFindings).toBe(0);
    const record = readRecord(s);
    expect(record).toMatchObject({ id: 'tiny', previousManifestPath: PUBLISHED, localManifestPath: expected });
    expect(Number.isNaN(Date.parse(record['installedAt'] as string))).toBe(false);
    expect(out).toContain('tiny');
    expect(out).toContain('1.2.3');
    expect(out).toContain(expected);
    expect(out).toContain(PUBLISHED);
    expect(out).toContain(`app-core-cli install-local ${s.moduleDir} --revert`);
  });

  it('stamps BUNDLE_VERSION, else a local semver version', async () => {
    const s = await setup();
    await run([s.moduleDir], { ...s.env, BUNDLE_VERSION: '2026.12.1-7' });
    const manifestPath = path.join(s.moduleDir, 'dist-module', 'manifest.json');
    expect((JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { version: string }).version).toBe('2026.12.1-7');
    await run([s.moduleDir], s.env);
    const version = (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { version: string }).version;
    expect(version).toMatch(/^0\.0\.0-local\.\d{14}$/);
    expect(semver.valid(version)).toBe(version);
  });

  it('keeps the original published path when installed twice in a row, and revert goes back to it', async () => {
    const s = await setup();
    await run([s.moduleDir, '--version', '1.0.0'], s.env);
    const second = await run([s.moduleDir, '--version', '1.0.1'], s.env);
    expect(second.code).toBe(0);
    expect(readRecord(s)['previousManifestPath']).toBe(PUBLISHED);
    expect(registeredPath(s)).toBe(path.resolve(s.moduleDir, 'dist-module', 'manifest.json'));
    expect(second.out).toContain('kept from the first local install');

    fs.mkdirSync(path.dirname(PUBLISHED), { recursive: true });
    fs.writeFileSync(PUBLISHED, '{}');
    try {
      const reverted = await run([s.moduleDir, '--revert'], s.env);
      expect(reverted.code).toBe(0);
      expect(fake?.posts.at(-1)?.body).toEqual({ id: 'tiny', source: { type: 'file', path: PUBLISHED } });
      expect(registeredPath(s)).toBe(PUBLISHED);
      expect(fs.existsSync(recordPath(s))).toBe(false);
    } finally {
      fs.rmSync(path.dirname(path.dirname(PUBLISHED)), { recursive: true, force: true });
    }
  });

  it('records that nothing was replaced, and revert unregisters', async () => {
    const s = await setup({ published: null });
    const installed = await run([s.moduleDir, '--version', '1.0.0'], s.env);
    expect(installed.code).toBe(0);
    expect(installed.out).toContain('replaced nothing');
    expect(readRecord(s)['previousManifestPath']).toBeUndefined();
    const reverted = await run([s.moduleDir, '--revert'], s.env);
    expect(reverted.code).toBe(0);
    expect(fake?.posts.at(-1)).toMatchObject({ url: '/api/modules/unregister', body: { id: 'tiny' } });
    expect(fs.existsSync(recordPath(s))).toBe(false);
  });

  it('revert without a record says so and exits non-zero', async () => {
    const s = await setup();
    const { code, err } = await run([s.moduleDir, '--revert'], s.env);
    expect(code).toBe(1);
    expect(err).toContain('no local install of "tiny" is recorded');
    expect(fake?.posts).toEqual([]);
  });

  it('refused: prints the reason, exits non-zero, keeps the registry and leaves no record', async () => {
    const s = await setup();
    fake!.mode = 'refuse';
    const { code, err } = await run([s.moduleDir, '--version', '1.0.0'], s.env);
    expect(code).toBe(1);
    expect(err).toContain('shared package react is too old');
    expect(registeredPath(s)).toBe(PUBLISHED);
    expect(fs.existsSync(recordPath(s))).toBe(false);
  });

  it('refused after an earlier install: the earlier record is back as it was', async () => {
    const s = await setup();
    await run([s.moduleDir, '--version', '1.0.0'], s.env);
    const before = fs.readFileSync(recordPath(s), 'utf8');
    fake!.mode = 'refuse';
    expect((await run([s.moduleDir, '--version', '1.0.1'], s.env)).code).toBe(1);
    expect(fs.readFileSync(recordPath(s), 'utf8')).toBe(before);
  });

  it('unconfirmed: non-zero, points at GET /api/modules', async () => {
    const s = await setup();
    fake!.mode = 'reset';
    const { code, err } = await run([s.moduleDir, '--version', '1.0.0'], s.env);
    expect(code).toBe(1);
    expect(err).toContain('not confirmed');
    expect(err).toContain('GET /api/modules');
  });

  it('deferred (app-core not running): non-zero, says to start it, keeps the record for the revert', async () => {
    const s = await setup();
    await fake?.close();
    const { code, err } = await run([s.moduleDir, '--version', '1.0.0'], { ...s.env, APP_CORE_PORT: String(await freePort()) });
    expect(code).toBe(1);
    expect(err).toContain('app-core-cli serve');
    expect(readRecord(s)['previousManifestPath']).toBe(PUBLISHED);
  });

  it('app-core not installed (no config dir): non-zero, creates nothing', async () => {
    const s = await setup();
    const missing = path.join(s.configDir, 'nope');
    const { code, err } = await run([s.moduleDir, '--version', '1.0.0'], { ...s.env, APP_CORE_CONFIG_DIR: missing });
    expect(code).toBe(1);
    expect(err).toContain('not installed');
    expect(fs.existsSync(missing)).toBe(false);
  });

  it('a packaging failure prints the problems and registers nothing', async () => {
    const s = await setup({ moduleOverrides: { 'src/dsl-views/home.yaml': null } });
    const { code, err } = await run([s.moduleDir, '--version', '1.0.0'], s.env);
    expect(code).toBe(1);
    expect(err).toContain('packaging failed, nothing was registered');
    expect(fake?.posts).toEqual([]);
    expect(fs.existsSync(recordPath(s))).toBe(false);
  });

  it('refuses a folder without manifest.json, and a mixed revert', async () => {
    const s = await setup();
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-empty-'));
    dirs.push(empty);
    const missing = await run([empty], s.env);
    expect(missing.code).toBe(1);
    expect(missing.err).toContain('manifest.json does not exist');
    const mixed = await run([s.moduleDir, '--revert', '--version', '1.0.0'], s.env);
    expect(mixed.code).toBe(1);
    expect(mixed.err).toContain('--revert');
    expect((await run([], s.env)).err).toContain('Usage: app-core-cli install-local');
    expect((await run([s.moduleDir, '--nope'], s.env)).err).toContain('Unknown option "--nope"');
    expect(fake?.posts).toEqual([]);
  });
});

describe('install-local: the profile it targets (prod | dev)', () => {
  it('names its target, the config dir and the port in the output', async () => {
    const s = await setup();
    const { code, out } = await run([s.moduleDir, '--version', '1.2.3'], s.env);
    expect(code).toBe(0);
    expect(out).toMatch(/target: dev .*app-core-cli-config-/);
    expect(out).toContain(`port ${fake?.port}`);
  });
  it('refuses a profile that is neither prod nor dev, and registers nothing', async () => {
    const s = await setup();
    const { code, err } = await run([s.moduleDir, '--profile', 'staging'], s.env);
    expect(code).toBe(1);
    expect(err).toMatch(/--profile.*"staging".*prod.*dev/s);
    expect(fake?.posts).toEqual([]);
  });
  it('once dev comes first: dev is the default target and prod refuses a local build, saying where to go', async () => {
    const s = await setup();
    let out = '';
    let err = '';
    const deps = { env: { ...s.env, APP_CORE_PROFILE: 'prod' }, devFirst: true, stdout: { write: (t: string) => (out += t) }, stderr: { write: (t: string) => (err += t) } };
    expect(await runInstallLocal([s.moduleDir], deps)).toBe(1);
    expect(err).toMatch(/prod only gets published builds/);
    expect(err).toContain('--profile dev');
    expect(fake?.posts).toEqual([]);
    err = '';
    expect(await runInstallLocal([s.moduleDir, '--version', '1.2.3'], { ...deps, env: s.env })).toBe(0);
    expect(out).toMatch(/target: dev /);
  });
});

describe('install-local: the lib it builds for the dev app-core', () => {
  it('keeps the generated known keys of the entries on the dev target, and strips them on the prod one', async () => {
    const index = "import { Hello } from './Hello.js';\nexport default [{ name: 'Hello', component: Hello, knownKeys: process.env.NODE_ENV === 'production' ? [] : ['who'] }];\n";
    const manifest = JSON.stringify({ ...BASE_MANIFEST, id: 'tiny', dslLib: { shared: { react: '^19' } } });
    const files = { ...DSL_COMPONENT_FILES, 'manifest.json': manifest, 'src/dsl-components/index.ts': index };
    const s = await setup({ moduleOverrides: files });
    const libFile = path.join(s.moduleDir, 'dist-module', 'dsl-lib', 'entries.mjs');
    const dev = await run([s.moduleDir, '--version', '1.0.0'], s.env);
    expect(dev.code).toBe(0);
    expect(fs.readFileSync(libFile, 'utf8')).toContain('"who"');
    // The prod target refuses a local build once dev comes first, so the strip is shown through the option of the packager (package.devLib.test.ts).
  });
});

describe('install-local --watch', () => {
  const until = async (done: () => boolean): Promise<void> => {
    for (let i = 0; i < 1000 && !done(); i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(done()).toBe(true);
  };

  it('installs again on a source change and after another registration of the id, and ends on --revert', async () => {
    const publishedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-published-'));
    dirs.push(publishedDir);
    const published = path.join(publishedDir, 'manifest.json');
    fs.writeFileSync(published, '{}');
    const s = await setup({ published });
    let out = '';
    let err = '';
    const controller = new AbortController();
    const running = runInstallLocal([s.moduleDir, '--watch'], {
      env: s.env,
      stdout: { write: (t) => (out += t) },
      stderr: { write: (t) => (err += t) },
      signal: controller.signal,
      watchTiming: { debounceMs: 20, registryCheckMs: 50 },
    });
    const local = path.resolve(s.moduleDir, 'dist-module', 'manifest.json');
    try {
      await until(() => out.includes('Ctrl+C to stop'));
      expect(fake?.posts).toHaveLength(1);

      const manifest = path.join(s.moduleDir, 'manifest.json');
      fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8') + '\n');
      await until(() => fake?.posts.length === 2);

      // What a module daemon does at its start.
      await new Promise((resolve) => setTimeout(resolve, 100));
      fs.writeFileSync(path.join(s.configDir, 'modules', 'tiny.json'), JSON.stringify({ id: 'tiny', source: { type: 'file', path: published } }));
      await until(() => registeredPath(s) === local);
      expect(err).toContain('registered again from another path');
      expect(readRecord(s)['previousManifestPath']).toBe(published);

      const reverted = await run([s.moduleDir, '--revert'], s.env);
      expect(reverted.code).toBe(0);
      expect(await running).toBe(0);
      expect(out).toContain('watch stopped');
      expect(registeredPath(s)).toBe(published);
    } finally {
      controller.abort();
      await running;
    }
  }, 60_000);

  it('refuses --poll alone and --watch with --revert', async () => {
    const s = await setup();
    expect((await run([s.moduleDir, '--poll'], s.env)).err).toContain('add --watch');
    expect((await run([s.moduleDir, '--watch', '--revert'], s.env)).err).toContain('contradict');
  });
});
