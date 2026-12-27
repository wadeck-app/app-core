import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer } from '../src/server.js';
import { writeRegistryEntry } from '../src/modules/registry.js';
import { fixtureManifest } from './fixtureManifests.js';

interface ListBody {
  modules: Array<{ id: string; version: string }>;
  failed: Array<{ id: string; source: string; error: string; failedAt: string; cause: string; stillRunning?: string }>;
}

describe('a module whose registered manifest folder is gone keeps serving from its last good copy', () => {
  let configDir: string;
  let ownerDir: string;
  let manifest: string;
  let stderrLines: string[];

  // The owner's folder: a copy of a built fixture the test can delete, like an owner replacing a versioned folder.
  function installOwnerFolder(fixture: string): string {
    fs.rmSync(ownerDir, { recursive: true, force: true });
    fs.cpSync(path.dirname(fixtureManifest(fixture)), ownerDir, { recursive: true });
    return path.join(ownerDir, 'manifest.json');
  }

  function register(): void {
    writeRegistryEntry(path.join(configDir, 'modules'), { id: 'module-c', source: { type: 'file', path: manifest } });
  }

  async function list(server: Awaited<ReturnType<typeof buildServer>>['server']): Promise<ListBody> {
    return (await server.inject({ method: 'GET', url: '/api/modules' })).json() as ListBody;
  }

  beforeEach(() => {
    configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-stale-'));
    ownerDir = path.join(configDir, 'owner', 'app-module', '1.0.0');
    stderrLines = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      stderrLines.push(String(chunk));
      return true;
    });
    manifest = installOwnerFolder('app-module-live-page');
    register();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(configDir, { recursive: true, force: true });
  });

  it('serves the copy after a restart, lists the module as stale with the error, says it once on stderr', async () => {
    const first = await buildServer({ configDir });
    expect((await list(first.server)).failed).toEqual([]);
    expect(fs.existsSync(path.join(configDir, 'module-cache', 'module-c'))).toBe(true);
    await first.server.close();

    fs.rmSync(path.join(configDir, 'owner'), { recursive: true, force: true });
    stderrLines.length = 0;
    const second = await buildServer({ configDir });

    const body = await list(second.server);
    expect(body.modules.map((m) => m.id)).toEqual(['module-c']);
    expect((await second.server.inject({ method: 'GET', url: '/api/modules/module-c/greeting' })).statusCode).toBe(200);
    expect(body.failed).toHaveLength(1);
    expect(body.failed[0]).toMatchObject({ id: 'module-c', source: manifest, cause: 'stale', stillRunning: body.modules[0].version });
    expect(body.failed[0].error).toContain(`the manifest ${manifest} does not exist`);
    expect(Number.isNaN(Date.parse(body.failed[0].failedAt))).toBe(false);

    const lines = stderrLines.filter((l) => l.includes('"module-c"') && l.includes('copy'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(manifest);
    expect(lines[0]).toContain('register');

    // A second load of the same stale module does not repeat the line.
    stderrLines.length = 0;
    await second.manager.loadFromEntry({ id: 'module-c', source: { type: 'file', path: manifest } });
    expect(stderrLines.filter((l) => l.includes('copy'))).toHaveLength(0);
    await second.server.close();
  });

  it('with no copy, a missing manifest fails exactly as before', async () => {
    fs.rmSync(path.join(configDir, 'owner'), { recursive: true, force: true });
    const { server } = await buildServer({ configDir });
    const body = await list(server);
    expect(body.modules).toEqual([]);
    expect(body.failed).toHaveLength(1);
    expect(body.failed[0]).toMatchObject({ id: 'module-c', cause: 'error' });
    expect(body.failed[0].error).toContain(`the manifest ${manifest} does not exist`);
    await server.close();
  });

  it('a manifest that is not valid JSON stays failed even with a copy', async () => {
    const first = await buildServer({ configDir });
    await first.server.close();
    fs.writeFileSync(manifest, '{ not json');
    const { server } = await buildServer({ configDir });
    const body = await list(server);
    expect(body.modules).toEqual([]);
    expect(body.failed[0]).toMatchObject({ id: 'module-c', cause: 'error' });
    expect(body.failed[0].error).toContain('not valid JSON');
    await server.close();
  });

  it('registering a valid path again clears the stale entry and refreshes the copy', async () => {
    const first = await buildServer({ configDir });
    await first.server.close();
    fs.rmSync(path.join(configDir, 'owner'), { recursive: true, force: true });
    const { server } = await buildServer({ configDir });
    expect((await list(server)).failed[0]?.cause).toBe('stale');

    const fresh = path.join(configDir, 'owner2', 'manifest.json');
    fs.cpSync(path.dirname(fixtureManifest('app-module-live-page')), path.dirname(fresh), { recursive: true });
    const res = await server.inject({ method: 'POST', url: '/api/modules/update', payload: { id: 'module-c', source: { type: 'file', path: fresh } } });
    expect(res.statusCode).toBe(200);
    const body = await list(server);
    expect(body.failed).toEqual([]);
    expect(body.modules.map((m) => m.id)).toEqual(['module-c']);
    expect(fs.existsSync(path.join(configDir, 'module-cache', 'module-c', 'manifest.json'))).toBe(true);
    expect(fs.readdirSync(path.join(configDir, 'module-cache'))).toEqual(['module-c']);
    await server.close();
  });

  it('unregistering removes the copy, also while the module is stale', async () => {
    const first = await buildServer({ configDir });
    await first.server.close();
    fs.rmSync(path.join(configDir, 'owner'), { recursive: true, force: true });
    const { server } = await buildServer({ configDir });
    const res = await server.inject({ method: 'POST', url: '/api/modules/unregister', payload: { id: 'module-c' } });
    expect(res.statusCode).toBe(200);
    expect(fs.existsSync(path.join(configDir, 'module-cache', 'module-c'))).toBe(false);
    const body = await list(server);
    expect(body.modules).toEqual([]);
    expect(body.failed).toEqual([]);
    await server.close();
  });

  it('a load of the same version does not copy again', async () => {
    const first = await buildServer({ configDir });
    const marker = path.join(configDir, 'module-cache', 'module-c', 'marker.txt');
    fs.writeFileSync(marker, 'kept');
    await first.manager.loadFromEntry({ id: 'module-c', source: { type: 'file', path: manifest } });
    expect(fs.existsSync(marker)).toBe(true);
    await first.server.close();
  });
});
