import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ModuleManager, newChangeReport, type ChangeReport } from '../src/modules/loader.js';
import { MAX_KEPT_ROLLBACK_FOLDERS } from '../src/modules/dataRollback.js';
import { buildServer } from '../src/server.js';
import { readModuleLog, resetModuleLog, writeTestModule, type TestModuleSpec } from './moduleFactory.js';

// Contract (CORE-117): an update whose migrate or setup fails puts the previous version and its data back.

let configDir: string;
let scratch: string;

beforeEach(() => {
  configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-rollback-'));
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-rollback-mods-'));
  resetModuleLog();
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(configDir, { recursive: true, force: true });
  fs.rmSync(scratch, { recursive: true, force: true });
});

const IMPORTS = "import * as fs from 'node:fs';\nimport * as path from 'node:path';\n";
const note = (line: string): string => `(globalThis.__moduleLog ??= []).push('${line}');`;
const write = (file: string, text: string): string => `fs.writeFileSync(path.join(ctx.dataDir, '${file}'), '${text}');`;

// Version 1: keeps value.txt, answers it on /value, flushes flushed.txt at teardown.
const V1: TestModuleSpec = {
  backend: `${IMPORTS}export default function (ctx) {
  ${note('setup:v1')}
  const file = path.join(ctx.dataDir, 'value.txt');
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, 'one');
  }
  ctx.registerRoute('GET', '/value', (req, reply) => reply.send({ value: fs.readFileSync(file, 'utf8') }));
}\n`,
  teardown: `${IMPORTS}export default function (ctx) { ${write('flushed.txt', 'by teardown')} }\n`,
};

// Version 2: changes the data, registers a route and a timer, then throws.
const BROKEN_V2: TestModuleSpec = {
  version: '2.0.0',
  backend: `${IMPORTS}export default function (ctx) {
  ${write('value.txt', 'two')}
  ${write('new.txt', 'new')}
  ctx.registerRoute('GET', '/new', (req, reply) => reply.send({}));
  ctx.setInterval(() => { ${note('tick:v2')} }, 5);
  throw new Error('v2 exploded');
}\n`,
};

const entryFor = (spec: TestModuleSpec, id = 'm') => ({ id, source: { type: 'file' as const, path: writeTestModule(scratch, id, spec) } });
const dataFile = (name: string): string => path.join(configDir, 'data', 'm', name);
const read = (file: string): string => fs.readFileSync(file, 'utf8');
const rollbackRoot = (): string => path.join(configDir, 'module-rollback', 'm');
const kept = (): string[] => (fs.existsSync(rollbackRoot()) ? fs.readdirSync(rollbackRoot()) : []);
const persisted = (): unknown => JSON.parse(read(path.join(configDir, 'state', 'm.json')));

function value(manager: ModuleManager): unknown {
  const found = manager.routeRegistry.find('m', 'GET', '/value');
  if (found === undefined) {
    return 'no route';
  }
  let sent: unknown;
  void found.handler({ params: {} } as never, { send: (v: unknown) => (sent = v) } as never);
  return sent;
}

async function failedUpdate(manager: ModuleManager, spec: TestModuleSpec): Promise<{ message: string; report: ChangeReport }> {
  const report = newChangeReport();
  try {
    await manager.loadFromEntry(entryFor(spec), report);
  } catch (err) {
    return { message: (err as Error).message, report };
  }
  throw new Error('the update was expected to fail');
}

async function running(spec: TestModuleSpec = V1): Promise<ModuleManager> {
  const manager = new ModuleManager({ configDir });
  await manager.loadFromEntry(entryFor(spec));
  return manager;
}

describe('a failed update puts the previous version back', () => {
  it('setup throws: data restored (teardown flush included), failed data kept, old routes answer, nothing of the new one left', async () => {
    const manager = await running();

    const { message, report } = await failedUpdate(manager, BROKEN_V2);

    expect(report.failure, message).toBe('rolled-back');
    expect(manager.get('m')?.manifest.version).toBe('1.0.0');
    expect(readModuleLog()).toEqual(['setup:v1', 'setup:v1']);
    expect(value(manager)).toEqual({ value: 'one' });
    expect(read(dataFile('flushed.txt'))).toBe('by teardown');
    expect(fs.existsSync(dataFile('new.txt'))).toBe(false);
    expect(manager.routeRegistry.find('m', 'GET', '/new')).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(readModuleLog()).not.toContain('tick:v2');
    expect(persisted()).toEqual({ version: '1.0.0' });
    expect(kept()).toHaveLength(1);
    const failedData = path.join(rollbackRoot(), kept()[0]!);
    expect(failedData).toMatch(/failed-update$/);
    expect(read(path.join(failedData, 'value.txt'))).toBe('two');
    expect(message).toContain('v2 exploded');
    expect(message).toContain('Version 1.0.0 was put back and runs again');
    expect(message).toContain(failedData);
    expect(manager.listFailed()).toEqual([expect.objectContaining({ id: 'm', error: message })]);
  });

  it('migrate throws: the data it half changed is restored', async () => {
    const manager = await running();

    const { message } = await failedUpdate(manager, {
      version: '2.0.0',
      migrate: `${IMPORTS}export default function (ctx) { ${write('value.txt', 'half')} throw new Error('migrate exploded'); }\n`,
    });

    expect(message).toMatch(/migrate \(.*\) from 1\.0\.0 to 2\.0\.0 failed: migrate exploded\. Version 1\.0\.0 was put back/);
    expect(value(manager)).toEqual({ value: 'one' });
    expect(persisted()).toEqual({ version: '1.0.0' });
  });

  it('keeps nothing when the failed update did not change the data', async () => {
    const manager = await running();

    const { message } = await failedUpdate(manager, { version: '2.0.0', backend: "export default function () { throw new Error('early'); }\n" });

    expect(message).toContain('had not changed its data');
    expect(kept()).toEqual([]);
  });

  it('a successful update removes the backup', async () => {
    const manager = await running();

    await manager.loadFromEntry(entryFor({ version: '2.0.0' }));

    expect(fs.existsSync(rollbackRoot())).toBe(false);
  });

  it('a backup that cannot be made refuses the update before the teardown', async () => {
    const manager = await running();
    fs.writeFileSync(path.join(configDir, 'module-rollback'), 'a file where the folder goes');

    const { message, report } = await failedUpdate(manager, BROKEN_V2);

    expect(report.failure).toBe('rejected');
    expect(message).toMatch(/update was not started and version 1\.0\.0 keeps running: cannot back up its data folder .*Fix:/s);
    expect(fs.existsSync(dataFile('flushed.txt'))).toBe(false);
    expect(readModuleLog()).toEqual(['setup:v1']);
    expect(value(manager)).toEqual({ value: 'one' });
  });

  it('a backup that fails after the teardown starts the previous version again on its untouched data', async () => {
    const blocked = path.join(configDir, 'module-rollback').replaceAll('\\', '/');
    const manager = await running({
      ...V1,
      teardown: `${IMPORTS}export default function () { fs.rmSync('${blocked}', { recursive: true, force: true }); fs.writeFileSync('${blocked}', 'x'); }\n`,
    });

    const { message, report } = await failedUpdate(manager, BROKEN_V2);

    expect(report.failure).toBe('rolled-back');
    expect(message).toContain('cannot back up its data folder');
    expect(message).toContain('Its data was not touched');
    expect(value(manager)).toEqual({ value: 'one' });
  });

  it('a rollback that fails leaves the module failed, states both failures and where the data is', async () => {
    const manager = await running({
      backend: `${IMPORTS}export default function (ctx) {
  if (globalThis.__moduleLog.includes('once')) {
    throw new Error('v1 cannot start twice');
  }
  ${note('once')}
  ${write('value.txt', 'one')}
}\n`,
    });

    const { message, report } = await failedUpdate(manager, BROKEN_V2);

    expect(report.failure).toBe('failed');
    expect(manager.get('m')).toBeUndefined();
    expect(message).toContain('v2 exploded');
    expect(message).toContain('Putting version 1.0.0 back failed too: v1 cannot start twice');
    const folders = kept().map((name) => path.join(rollbackRoot(), name));
    expect(folders).toHaveLength(2);
    for (const folder of folders) {
      expect(message).toContain(folder);
    }
    expect(read(path.join(folders.find((f) => f.endsWith('before-update'))!, 'value.txt'))).toBe('one');
    expect(persisted()).toEqual({ version: '1.0.0' });
  });

  it('a timed-out step keeps the backup, since it may still write', async () => {
    const manager = new ModuleManager({ configDir, hookTimeoutMs: 1000 });
    await manager.loadFromEntry(entryFor(V1));

    const { message } = await failedUpdate(manager, { version: '2.0.0', backend: 'export default function () { return new Promise(() => {}); }\n' });

    expect(message).toContain('may still be running');
    expect(kept()).toHaveLength(1);
    expect(value(manager)).toEqual({ value: 'one' });
  });

  it(`refuses updates once ${MAX_KEPT_ROLLBACK_FOLDERS} folders are kept, and deletes none`, async () => {
    const manager = await running();
    for (let i = 0; i < MAX_KEPT_ROLLBACK_FOLDERS; i++) {
      await failedUpdate(manager, BROKEN_V2);
    }
    expect(kept()).toHaveLength(MAX_KEPT_ROLLBACK_FOLDERS);

    const { message, report } = await failedUpdate(manager, { version: '2.1.0' });

    expect(report.failure).toBe('rejected');
    expect(message).toContain(`${rollbackRoot()} already holds ${MAX_KEPT_ROLLBACK_FOLDERS} folders`);
    expect(kept()).toHaveLength(MAX_KEPT_ROLLBACK_FOLDERS);
    expect(manager.get('m')?.manifest.version).toBe('1.0.0');
  });

  it('does not restore a data folder shared with another instance, and says so', async () => {
    const root = configDir;
    configDir = path.join(root, '.app-core-dev');
    fs.mkdirSync(configDir);
    fs.writeFileSync(path.join(configDir, 'data-links.json'), '{"m":"prod"}');
    try {
      const manager = await running();

      const { message, report } = await failedUpdate(manager, BROKEN_V2);

      expect(report.failure).toBe('failed');
      expect(message).toContain('is not restored: its data folder');
      expect(message).toContain('shared with another instance');
      expect(manager.get('m')).toBeUndefined();
    } finally {
      configDir = root;
    }
  });

  it('dependents stay loaded, held requests are answered by the previous version, and the list says it still runs', async () => {
    const app = await buildServer({ configDir });
    try {
      const post = async (id: string, spec: TestModuleSpec) => app.server.inject({ method: 'POST', url: '/api/modules/update', payload: entryFor(spec, id) });
      await post('m', V1);
      await post('b', { requires: { m: '*' } });

      const update = post('m', {
        version: '2.0.0',
        backend: "export default async function () { await new Promise((r) => setTimeout(r, 200)); throw new Error('slow boom'); }\n",
      });
      await vi.waitFor(() => expect(app.manager.listReloading()).toHaveLength(1));
      const held = await app.server.inject({ method: 'GET', url: '/api/modules/m/value' });
      const res = await update;

      expect(held.json()).toEqual({ value: 'one' });
      expect(res.statusCode).toBe(500);
      expect(res.json()).toMatchObject({ cascaded: [], retained: false });
      expect(res.json<{ error: string }>().error).toContain('version 1.0.0 of "m" keeps serving');
      const list = (await app.server.inject({ method: 'GET', url: '/api/modules' })).json<{ modules: Array<{ id: string }>; failed: Array<{ id: string; stillRunning?: string }> }>();
      expect(list.modules.map((mod) => mod.id).sort()).toEqual(['b', 'm']);
      expect(list.failed).toEqual([expect.objectContaining({ id: 'm', stillRunning: '1.0.0' })]);
    } finally {
      await app.server.close();
    }
  });
});

// Node's CommonJS cache does not exist inside vitest's module graph: the COMPILED loader runs in a child node process, as in production.
describe('the previous CommonJS backend still runs after its file was overwritten (compiled loader, real Node)', () => {
  const loaderDist = path.join(import.meta.dirname, '..', 'dist', 'modules', 'loader.js');
  const CHILD_SCRIPT = `
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

const [loaderPath, dir] = process.argv.slice(2);
const { ModuleManager } = await import(pathToFileURL(loaderPath).href);
const manifest = path.join(dir, 'manifest.json');
const backend = path.join(dir, 'backend.cjs');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(manifest, JSON.stringify({ id: 'm', version: '1.0.0', backendEntryPath: './backend.cjs', extensionPoints: [{ kind: 'widget', slot: 'dashboard', label: 'W', view: { type: 'inline', value: { $type: 'Badge', label: 'w' } } }] }));
fs.writeFileSync(backend, "module.exports = (ctx) => ctx.registerRoute('GET', '/v', (req, reply) => reply.send('old'));\\n");
const manager = new ModuleManager({ configDir: path.join(dir, 'cfg') });
const entry = { id: 'm', source: { type: 'file', path: manifest } };
await manager.loadFromEntry(entry);
fs.writeFileSync(backend, "module.exports = () => { throw new Error('new code'); };\\n");
let message = '';
try { await manager.loadFromEntry(entry); } catch (err) { message = String(err); }
let answer;
manager.routeRegistry.find('m', 'GET', '/v').handler({ params: {} }, { send: (v) => { answer = v; } });
await manager.shutdown();
console.log(JSON.stringify({ answer, message }));
`;

  it('answers with the old code and warns that the front-end files are those on disk', () => {
    if (!fs.existsSync(loaderDist)) {
      throw new Error(`${loaderDist} not found: this test runs the compiled server. Run "npm run build" from the repository root first.`);
    }
    const script = path.join(configDir, 'run.mjs');
    fs.writeFileSync(script, CHILD_SCRIPT);
    const stdout = execFileSync(process.execPath, [script, loaderDist, path.join(scratch, 'module')], { encoding: 'utf8', stdio: 'pipe' });
    const result = JSON.parse(stdout.trim().split('\n').at(-1)!) as { answer: string; message: string };
    expect(result.answer).toBe('old');
    expect(result.message).toContain('new code');
    expect(result.message).toContain('Both builds use the folder');
  });
});
