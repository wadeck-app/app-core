import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { checkerProblem, compareCheckerVersions, MIN_CHECKER_CLI } from '../src/checker/checkerGate.js';
import { buildServer } from '../src/server.js';
import { fixtureManifest, scratchConfigDir } from './fixtureManifests.js';

const MIN = '2026.12.11-331';

// The module author picks the version of app-core-cli that packages the module: a bundle packaged by a CLI that let the layer rules be lowered
// must be refused where the author cannot choose, at the register endpoint of the shell.
describe('checkerProblem', () => {
  it('accepts a bundle checked by a CLI at or above the minimum, with no finding', () => {
    expect(checkerProblem({ checked: { cli: '2026.12.11-331-d9211728', layerFindings: 0 } }, MIN)).toBeUndefined();
    expect(checkerProblem({ checked: { cli: '2027.1.2-3-abcdef01', layerFindings: 0 } }, MIN)).toBeUndefined();
  });

  it('refuses a bundle with no record, saying which CLI packaged it and what to do', () => {
    const problem = checkerProblem({ id: 'x' }, MIN);
    expect(problem).toContain('"checked"');
    expect(problem).toContain('app-core-cli update');
    expect(problem).toContain('app-core-cli package');
  });

  it('refuses a CLI older than the minimum, naming both versions', () => {
    const problem = checkerProblem({ checked: { cli: '2026.12.11-325-948d8d83', layerFindings: 0 } }, MIN);
    expect(problem).toContain('2026.12.11-325-948d8d83');
    expect(problem).toContain(MIN);
    expect(problem).toContain('app-core-cli update');
  });

  it('refuses findings of the layer rules, whatever the CLI', () => {
    const problem = checkerProblem({ checked: { cli: '2026.12.11-400-abcdef01', layerFindings: 3 } }, MIN);
    expect(problem).toContain('3');
    expect(problem).toContain('no-styling-in-business');
  });

  it('refuses a CLI version it cannot read (a build from sources) instead of letting it pass', () => {
    expect(checkerProblem({ checked: { cli: '0.0.0-dev', layerFindings: 0 } }, MIN)).toContain('0.0.0-dev');
  });

  it('refuses a record of the wrong shape', () => {
    expect(checkerProblem({ checked: 'yes' }, MIN)).toContain('"checked"');
    expect(checkerProblem({ checked: { cli: '2026.12.11-400-a' } }, MIN)).toContain('layerFindings');
  });
});

describe('compareCheckerVersions', () => {
  it('orders by date then by build number, the hash says nothing', () => {
    expect(compareCheckerVersions('2026.12.11-331-aaaaaaaa', '2026.12.11-331-bbbbbbbb')).toBe(0);
    expect(compareCheckerVersions('2026.12.11-332', '2026.12.11-331')).toBeGreaterThan(0);
    expect(compareCheckerVersions('2026.12.9-999', '2026.12.11-1')).toBeLessThan(0);
    expect(compareCheckerVersions('0.0.1', MIN)).toBeUndefined();
  });

  it('has a minimum that is itself readable', () => {
    expect(compareCheckerVersions(MIN_CHECKER_CLI, MIN_CHECKER_CLI)).toBe(0);
  });
});

describe('POST /api/modules/register with a minimum checker', () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const dir of folders.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  // A copy of the packaged minimal fixture whose manifest carries `checked` (or not).
  const bundle = (checked: unknown): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-checked-'));
    folders.push(dir);
    fs.cpSync(path.dirname(fixtureManifest('app-module-minimal')), dir, { recursive: true });
    const file = path.join(dir, 'manifest.json');
    const manifest: Record<string, unknown> = JSON.parse(fs.readFileSync(file, 'utf8'));
    // The fixtures already carry the record of the CLI that packaged them: the test decides what the manifest says.
    const { checked: _packaged, ...withoutRecord } = manifest;
    fs.writeFileSync(file, JSON.stringify(checked === undefined ? withoutRecord : { ...withoutRecord, checked }));
    return file;
  };
  const register = async (minChecker: string | undefined, file: string, route = 'register') => {
    const { server } = await buildServer({ configDir: scratchConfigDir(), ...(minChecker === undefined ? {} : { minChecker }) });
    try {
      const id = (JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string }).id;
      return await server.inject({ method: 'POST', url: `/api/modules/${route}`, payload: { id, source: { type: 'file', path: file } } });
    } finally {
      await server.close();
    }
  };

  it('refuses a bundle with no record with a 400 that names the fix, and registers nothing', async () => {
    const res = await register(MIN, bundle(undefined));
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('app-core-cli update');
  });

  it('refuses an update the same way', async () => {
    expect((await register(MIN, bundle(undefined), 'update')).statusCode).toBe(400);
  });

  it('refuses a record with findings', async () => {
    const res = await register(MIN, bundle({ cli: '2026.12.11-400-abcdef01', layerFindings: 2 }));
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('no-styling-in-business');
  });

  it('accepts a bundle checked by a recent CLI', async () => {
    expect((await register(MIN, bundle({ cli: '2026.12.11-400-abcdef01', layerFindings: 0 }))).statusCode).toBe(201);
  });

  it('enforces nothing when no minimum is given (tests and sources runs of the server only)', async () => {
    expect((await register(undefined, bundle(undefined))).statusCode).toBe(201);
  });
});
