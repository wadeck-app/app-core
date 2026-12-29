import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readServerPort } from '../src/config/portFile.js';
import { startServer } from '../src/start.js';

describe('startServer behind a front', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-public-port-'));

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(configDir, { recursive: true, force: true });
  });

  it('publishes APP_CORE_PUBLIC_PORT in the port file and listens on its own port', async () => {
    vi.stubEnv('APP_CORE_PUBLIC_PORT', '4999');
    const running = await startServer({ port: 0, configDir, minChecker: false });
    try {
      expect(running.port).not.toBe(4999);
      expect(readServerPort(configDir)).toBe(4999);
    } finally {
      await running.stop();
    }
  });
});
