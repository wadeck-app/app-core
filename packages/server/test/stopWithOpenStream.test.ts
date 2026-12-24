import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { startServer } from '../src/start.js';

let configDir: string;

beforeEach(() => {
  configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-stop-'));
});

afterEach(() => {
  fs.rmSync(configDir, { recursive: true, force: true });
});

// A page left open in a browser holds /api/events/modules open. stop() waited for it forever: a restart (after an update, the tray, "Restart now")
// closed the port and never started the next server (CORE-96).
describe('stop() with a page still connected to the event stream', () => {
  it('ends the open stream and resolves', async () => {
    const { port, stop } = await startServer({ port: 0, configDir, modulesDir: path.join(configDir, 'modules'), minChecker: false });
    const ended = new Promise<void>((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/events/modules', headers: { Accept: 'text/event-stream' } }, (res) => {
          expect(res.statusCode).toBe(200);
          res.on('data', () => undefined);
          res.on('close', () => resolve());
          res.on('error', () => resolve());
        })
        .on('error', reject);
    });
    // The stream is open once the answer headers came: give the request a moment to be accepted.
    await new Promise((r) => setTimeout(r, 200));
    const stopped = await Promise.race([stop().then(() => 'stopped'), new Promise((r) => setTimeout(() => r('hung'), 5000))]);
    expect(stopped).toBe('stopped');
    await ended;
  }, 15_000);
});
