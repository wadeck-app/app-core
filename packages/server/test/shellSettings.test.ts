import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer, type BuildServerOptions } from '../src/server.js';

describe('GET /api/shell-settings', () => {
  let root: string | undefined;
  let app: AppCoreServer | undefined;

  const settings = async (opts: BuildServerOptions) => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-shell-settings-'));
    app = await buildServer({ configDir: path.join(root, 'cfg'), ...opts });
    return (await app.server.inject({ method: 'GET', url: '/api/shell-settings' })).json();
  };

  afterEach(async () => {
    await app?.server.close();
    if (root !== undefined) {
      fs.rmSync(root, { recursive: true, force: true });
    }
    app = undefined;
    root = undefined;
  });

  it('says abTests and scenarios are off by default', async () => {
    expect(await settings({})).toEqual({ abTests: false, scenarios: false });
  });

  it('says scenarios are on, and only them, when the option is set', async () => {
    expect(await settings({ scenarios: true })).toEqual({ abTests: false, scenarios: true });
  });

  it('says both are on with both options', async () => {
    expect(await settings({ abTests: true, scenarios: true })).toEqual({ abTests: true, scenarios: true });
  });
});
