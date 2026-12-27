import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer } from '../src/server.js';
import { MIN_CHECKER_CLI } from '../src/checker/checkerGate.js';
import { fixtureManifest, scratchConfigDir } from './fixtureManifests.js';

// The ratchet through the real register/update routes: the baseline only goes down from one build of a module to the next.
describe('register and update with a ratcheted record', () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const dir of folders.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  const CLI = '2027.1.1-500-abcdef01';
  // A copy of the minimal fixture under the id `task` (the module the table gives a baseline to), with the record the test decides.
  const bundle = (id: string, version: string, ratcheted: number | undefined): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-ratchet-'));
    folders.push(dir);
    fs.cpSync(path.dirname(fixtureManifest('app-module-minimal')), dir, { recursive: true });
    const file = path.join(dir, 'manifest.json');
    const manifest: Record<string, unknown> = JSON.parse(fs.readFileSync(file, 'utf8'));
    const checked = { cli: CLI, layerFindings: 0, ...(ratcheted === undefined ? {} : { ratcheted: { 'fork-native-controls': ratcheted } }) };
    fs.writeFileSync(file, JSON.stringify({ ...manifest, id, version, checked }));
    return file;
  };

  it('accepts a count under the baseline, refuses an increase over the build already registered, accepts a decrease', async () => {
    const { server } = await buildServer({ configDir: scratchConfigDir(), minChecker: MIN_CHECKER_CLI });
    try {
      const send = (route: string, file: string) =>
        server.inject({ method: 'POST', url: `/api/modules/${route}`, payload: { id: 'task', source: { type: 'file', path: file } } });
      expect((await send('register', bundle('task', '1.0.0', 100))).statusCode).toBe(201);
      const up = await send('update', bundle('task', '1.0.1', 120));
      expect(up.statusCode).toBe(400);
      expect(up.body).toContain('120');
      expect(up.body).toContain('100');
      expect((await send('update', bundle('task', '1.0.2', 90))).statusCode).toBe(200);
    } finally {
      await server.close();
    }
  });

  it('refuses a ratcheted record for a module that has no baseline', async () => {
    const { server } = await buildServer({ configDir: scratchConfigDir(), minChecker: MIN_CHECKER_CLI });
    try {
      const file = bundle('minimal', '1.0.0', 5);
      const res = await server.inject({ method: 'POST', url: '/api/modules/register', payload: { id: 'minimal', source: { type: 'file', path: file } } });
      expect(res.statusCode).toBe(400);
      expect(res.body).toContain('fork-native-controls');
    } finally {
      await server.close();
    }
  });
});
