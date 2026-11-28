import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer } from '../src/server.js';

// A module that ships mock backends for its pages (src/dsl-scenarios, built by `package` as dsl-lib/scenarios.mjs, declared by `scenarios.entry`):
// the server only tells where the file is and serves it. It never imports it.
function writeModule(dir: string, scenarios: { entry: string } | undefined, files: Record<string, string> = { 'dsl-lib/scenarios.mjs': 'export default [];\n' }): string {
  fs.mkdirSync(path.join(dir, 'api-backend'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'manifest.json'),
    JSON.stringify({
      id: 'm1',
      version: '1.0.0',
      backendEntryPath: './api-backend/backend.mjs',
      extensionPoints: [{ kind: 'page', slot: 'nav', label: 'Items', view: { type: 'inline', value: { $type: 'Badge', label: 'x' } } }],
      ...(scenarios === undefined ? {} : { scenarios }),
    }),
  );
  fs.writeFileSync(path.join(dir, 'api-backend', 'backend.mjs'), 'export default function () {}\n');
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return path.join(dir, 'manifest.json');
}

describe('scenarios entry of a module', () => {
  let root: string;
  let app: AppCoreServer;

  const register = (file: string) => app.server.inject({ method: 'POST', url: '/api/modules/register', payload: { id: 'm1', source: { type: 'file', path: file } } });
  const summary = async () => ((await app.server.inject({ method: 'GET', url: '/api/modules' })).json() as { modules: Array<{ id: string; scenariosUrl?: string; dslLib?: unknown }> }).modules;

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-scenarios-'));
    app = await buildServer({ configDir: path.join(root, 'cfg') });
  });
  afterEach(async () => {
    await app.server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('is announced as scenariosUrl, cache-busted by version, size and date, even when the module has no dsl-lib', async () => {
    const res = await register(writeModule(path.join(root, 'mod'), { entry: './dsl-lib/scenarios.mjs' }));
    expect(res.statusCode).toBe(201);
    const [mod] = await summary();
    expect(mod?.dslLib).toBeUndefined();
    expect(mod?.scenariosUrl).toMatch(/^\/api\/modules\/m1\/_lib\/scenarios\.mjs\?v=1\.0\.0-\d/);
  });

  it('is served as JavaScript from that url', async () => {
    await register(writeModule(path.join(root, 'mod'), { entry: './dsl-lib/scenarios.mjs' }));
    const [mod] = await summary();
    const file = await app.server.inject({ method: 'GET', url: mod?.scenariosUrl ?? '/missing' });
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toMatch(/javascript/);
    expect(file.body).toBe('export default [];\n');
  });

  it('is absent from the summary of a module without scenarios', async () => {
    await register(writeModule(path.join(root, 'mod'), undefined));
    const [mod] = await summary();
    expect(mod).toBeDefined();
    expect(mod?.scenariosUrl).toBeUndefined();
  });

  it('refuses the module, naming the field, when the file is not there', async () => {
    const res = await register(writeModule(path.join(root, 'mod'), { entry: './dsl-lib/scenarios.mjs' }, { 'dsl-lib/other.txt': 'x' }));
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.body).toContain('scenarios.entry');
    expect(res.body).toContain('./dsl-lib/scenarios.mjs');
  });

  it('refuses a scenarios entry that leaves the dsl-lib folder', async () => {
    fs.mkdirSync(path.join(root, 'mod'), { recursive: true });
    fs.writeFileSync(path.join(root, 'mod', 'outside.mjs'), 'export default [];\n');
    const res = await register(writeModule(path.join(root, 'mod'), { entry: './outside.mjs' }));
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.body).toContain('scenarios.entry');
    expect(res.body).toContain('must be a path inside dsl-lib/');
  });
});
