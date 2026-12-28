import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer } from '../src/server.js';
import { writeTestModule, resetModuleLog, readModuleLog } from './moduleFactory.js';

const HEADER = 'x-app-core-module-build';

const backend = (answer: string): string =>
  `export default function (ctx) {\n` +
  `  ctx.registerRoute('GET', '/who', () => ({ answer: '${answer}' }));\n` +
  `  ctx.registerRoute('POST', '/save', () => { (globalThis.__moduleLog ??= []).push('saved:${answer}'); return { ok: true }; });\n` +
  `  ctx.registerRoute('POST', '/search', () => ({ ok: true }), { effect: 'read' });\n` +
  `}\n`;

describe('the build of a module', () => {
  let dir: string;
  let app: AppCoreServer;
  let baseUrl: string;

  async function start(): Promise<void> {
    app = await buildServer({ configDir: path.join(dir, 'cfg'), requireCliToken: false });
    await app.server.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP address');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  }

  const register = async (answer: string, version = '1.0.0'): Promise<void> => {
    const manifest = writeTestModule(dir, 'mod', { version, backend: backend(answer) });
    const res = await fetch(`${baseUrl}/api/modules/update`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'mod', source: { type: 'file', path: manifest } }) });
    expect(res.status).toBe(200);
  };
  const listedBuild = async (): Promise<string | undefined> => ((await (await fetch(`${baseUrl}/api/modules`)).json()) as { modules: Array<{ build?: string }> }).modules[0]?.build;
  const post = (route: string, build?: string): Promise<Response> => fetch(`${baseUrl}/api/modules/mod${route}`, { method: 'POST', ...(build === undefined ? {} : { headers: { [HEADER]: build } }) });

  beforeEach(async () => {
    resetModuleLog();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-build-'));
    await start();
  });

  afterEach(async () => {
    await app.server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('grows when the files change, with or without a new version, and is kept by the same files and a restart', async () => {
    await register('a');
    expect(await listedBuild()).toBe('1.0.0#1');
    await register('a');
    expect(await listedBuild()).toBe('1.0.0#1');
    await register('b');
    expect(await listedBuild()).toBe('1.0.0#2');
    await app.server.close();
    await start();
    expect(await listedBuild()).toBe('1.0.0#2');
    await register('b', '2.0.0');
    expect(await listedBuild()).toBe('2.0.0#3');
  });

  it('is said by the answers of the module routes', async () => {
    await register('a');
    expect((await fetch(`${baseUrl}/api/modules/mod/who`)).headers.get(HEADER)).toBe('1.0.0#1');
  });

  it('refuses a write made for another build without running it, and lets reads and clients without the header through', async () => {
    await register('a');
    await register('b');
    const stale = await post('/save', '1.0.0#1');
    expect(stale.status).toBe(409);
    expect(stale.headers.get(HEADER)).toBe('1.0.0#2');
    expect(await stale.json()).toMatchObject({ error: 'module-stale', module: 'mod', build: '1.0.0#2' });
    expect(readModuleLog()).toEqual([]);
    expect((await post('/search', '1.0.0#1')).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/modules/mod/who`, { headers: { [HEADER]: '1.0.0#1' } })).status).toBe(200);
    expect((await post('/save', '1.0.0#2')).status).toBe(200);
    expect((await post('/save')).status).toBe(200);
    expect(readModuleLog()).toEqual(['saved:b', 'saved:b']);
  });
});
