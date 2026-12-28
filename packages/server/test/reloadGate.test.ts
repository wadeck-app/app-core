import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer } from '../src/server.js';
import { ReloadGate } from '../src/modules/reloadGate.js';
import { writeTestModule } from './moduleFactory.js';

// A backend whose setup takes `delayMs`, then registers GET /who answering `version`; `fail` makes it throw after the delay.
function backend(version: string, delayMs: number, fail = false): string {
  return (
    `export default async function (ctx) {\n` +
    `  await new Promise((resolve) => setTimeout(resolve, ${delayMs}));\n` +
    (fail ? `  throw new Error('setup of ${version} exploded');\n` : '') +
    `  ctx.registerRoute('GET', '/who', () => ({ version: '${version}' }));\n` +
    `}\n`
  );
}

describe('ReloadGate', () => {
  it('answers "none" at once for a module that is not reloading', async () => {
    expect(await new ReloadGate().wait('a', 50)).toEqual({ status: 'none' });
  });

  it('releases the waiters as ready, or failed with the reason', async () => {
    const gate = new ReloadGate();
    gate.begin('a', { marker: 1 });
    const ok = gate.wait('a', 1000);
    gate.end('a');
    expect(await ok).toEqual({ status: 'ready' });
    gate.begin('a', { marker: 2 });
    const bad = gate.wait('a', 1000);
    gate.end('a', 'boom');
    expect(await bad).toEqual({ status: 'failed', reason: 'boom' });
    expect(gate.isReloading('a')).toBe(false);
  });

  it('gives up after the bound, naming it', async () => {
    const gate = new ReloadGate();
    gate.begin('a', {});
    const outcome = await gate.wait('a', 30);
    expect(outcome.status).toBe('timeout');
    expect(gate.isReloading('a')).toBe(true);
  });
});

describe('a module that reloads keeps answering', () => {
  let dir: string;
  let app: AppCoreServer;
  let baseUrl: string;
  let manifest: string;

  const post = (route: string, body: unknown): Promise<Response> =>
    fetch(`${baseUrl}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const register = (): Promise<Response> => post('/api/modules/update', { id: 'slow', source: { type: 'file', path: manifest } });

  async function start(reloadWaitMs?: number): Promise<void> {
    app = await buildServer({ configDir: path.join(dir, 'cfg'), ...(reloadWaitMs === undefined ? {} : { reloadWaitMs }) });
    await app.server.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP address');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  }

  // The previous version cannot be set up again either, so the reload ends with nothing running.
  const breakRollback = (): void => {
    app.manager.get('slow')!.setup = () => {
      throw new Error('v1 cannot start again');
    };
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-reload-'));
  });

  afterEach(async () => {
    await app.server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('serves a request sent during the reload with the NEW version, and lists the module as reloading', async () => {
    await start();
    manifest = writeTestModule(dir, 'slow', { version: '1.0.0', backend: backend('v1', 0) });
    expect((await register()).status).toBe(200);
    expect(await (await fetch(`${baseUrl}/api/modules/slow/who`)).json()).toEqual({ version: 'v1' });

    writeTestModule(dir, 'slow', { version: '2.0.0', backend: backend('v2', 300) });
    const reload = register();
    // Inside the window: the old instance is being replaced.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const listed = (await (await fetch(`${baseUrl}/api/modules`)).json()) as { modules: Array<{ id: string; version: string; reloading?: boolean }> };
    const entry = listed.modules.find((m) => m.id === 'slow');
    expect(entry).toBeDefined();
    expect(entry?.version).toBe('1.0.0');
    expect(entry?.reloading).toBe(true);
    const during = await fetch(`${baseUrl}/api/modules/slow/who`);
    expect(during.status).toBe(200);
    expect(await during.json()).toEqual({ version: 'v2' });
    expect((await reload).status).toBe(200);

    const after = (await (await fetch(`${baseUrl}/api/modules`)).json()) as { modules: Array<{ id: string; version: string; reloading?: boolean }> };
    expect(after.modules.find((m) => m.id === 'slow')).toMatchObject({ version: '2.0.0' });
    expect(after.modules.find((m) => m.id === 'slow')?.reloading).toBeUndefined();
  });

  it('answers a 503 naming the module and the reason to a request waiting for a reload that fails', async () => {
    await start();
    manifest = writeTestModule(dir, 'slow', { version: '1.0.0', backend: backend('v1', 0) });
    expect((await register()).status).toBe(200);

    writeTestModule(dir, 'slow', { version: '2.0.0', backend: backend('v2', 300, true) });
    breakRollback();
    const reload = register();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const during = await fetch(`${baseUrl}/api/modules/slow/who`);
    expect(during.status).toBe(503);
    const body = (await during.json()) as { error: string; module: string; reason: string };
    expect(body.module).toBe('slow');
    expect(body.reason).toContain('setup of v2 exploded');
    expect(body.error).toContain('slow');
    expect((await reload).status).toBe(500);
    // Once the reload is over and failed, the module is simply not served any more.
    expect((await fetch(`${baseUrl}/api/modules/slow/who`)).status).toBe(404);
  });

  it('waits for the _lib files too', async () => {
    await start();
    manifest = writeTestModule(dir, 'slow', { version: '1.0.0', backend: backend('v1', 0) });
    expect((await register()).status).toBe(200);
    writeTestModule(dir, 'slow', { version: '2.0.0', backend: backend('v2', 300, true) });
    breakRollback();
    const reload = register();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const lib = await fetch(`${baseUrl}/api/modules/slow/_lib/x.js`);
    expect(lib.status).toBe(503);
    expect(((await lib.json()) as { module: string }).module).toBe('slow');
    await reload;
  });

  it('stays a 404 for a module that is not registered', async () => {
    await start();
    const res = await fetch(`${baseUrl}/api/modules/ghost/who`);
    expect(res.status).toBe(404);
    expect((await fetch(`${baseUrl}/api/modules/ghost/_lib/x.js`)).status).toBe(404);
  });

  it('stops waiting after the bound with a 503 that says so', async () => {
    await start(50);
    manifest = writeTestModule(dir, 'slow', { version: '1.0.0', backend: backend('v1', 0) });
    expect((await register()).status).toBe(200);
    writeTestModule(dir, 'slow', { version: '2.0.0', backend: backend('v2', 400) });
    const reload = register();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const started = Date.now();
    const during = await fetch(`${baseUrl}/api/modules/slow/who`);
    expect(Date.now() - started).toBeLessThan(300);
    expect(during.status).toBe(503);
    expect(((await during.json()) as { reason: string }).reason).toContain('50');
    expect((await reload).status).toBe(200);
  });
});
