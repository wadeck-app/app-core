import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/server.js';
import { clientLogRoutes, MAX_MESSAGE_LENGTH, MAX_PER_MINUTE } from '../src/http/clientLog.js';

// An error the shell shows only in the browser console is gone once the tab is closed ("an error seen 3 h ago, no log to debug it"): the shell
// reports its lib load failures and page render errors here, and they end up in the log of the server (`orch job app-core-dev logs`).
describe('POST /api/client-log', () => {
  let app: FastifyInstance | undefined;
  let lines: string[];
  let now: number;

  const start = async () => {
    lines = [];
    now = Date.parse('2026-12-11T10:00:00Z');
    app = Fastify();
    await app.register(clientLogRoutes, { write: (line) => lines.push(line), now: () => now });
    return app;
  };
  const post = async (body: unknown) => (await start().then((server) => server.inject({ method: 'POST', url: '/api/client-log', payload: body as object })));
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('writes one line with the kind, the module and the message, and answers 204', async () => {
    const res = await post({ kind: 'lib-load', module: 'machine', message: 'Failed to load the components of module "machine"' });
    expect(res.statusCode).toBe(204);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe('[client] lib-load module=machine: Failed to load the components of module "machine"\n');
  });

  it('keeps one line per report: a line break in the message cannot forge another log line', async () => {
    await post({ kind: 'render', module: 'machine', message: 'boom\n[server] fake line\r\nmore' });
    expect(lines).toHaveLength(1);
    expect(lines[0]?.slice(0, -1)).not.toMatch(/[\r\n]/);
    expect(lines[0]).toContain('boom [server] fake line more');
  });

  it('cuts a long message and says so', async () => {
    await post({ kind: 'render', message: 'x'.repeat(MAX_MESSAGE_LENGTH + 500) });
    const line = lines[0] ?? '';
    expect(line.length).toBeLessThan(MAX_MESSAGE_LENGTH + 100);
    expect(line).toContain('(cut)');
  });

  it('refuses a report with no message or an unknown kind, saying what is expected', async () => {
    const noMessage = await post({ kind: 'render' });
    expect(noMessage.statusCode).toBe(400);
    expect(noMessage.body).toContain('message');
    const badKind = await (await start()).inject({ method: 'POST', url: '/api/client-log', payload: { kind: 'whatever', message: 'x' } });
    expect(badKind.statusCode).toBe(400);
    expect(badKind.body).toContain('lib-load');
    expect(lines).toEqual([]);
  });

  it('writes at most a number of reports per minute, says once that it dropped the others, and starts again the next minute', async () => {
    const server = await start();
    const send = () => server.inject({ method: 'POST', url: '/api/client-log', payload: { kind: 'render', message: 'again' } });
    for (let i = 0; i < MAX_PER_MINUTE + 20; i += 1) {
      await send();
    }
    const written = lines.filter((line) => line.includes('again'));
    expect(written).toHaveLength(MAX_PER_MINUTE);
    expect(lines.filter((line) => line.includes('dropped'))).toHaveLength(1);
    now += 61_000;
    await send();
    expect(lines.filter((line) => line.includes('again'))).toHaveLength(MAX_PER_MINUTE + 1);
  });
});

describe('POST /api/client-log on the real server', () => {
  it('is served by app-core, and refuses a page of another site (the guard of every route)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-client-log-'));
    const real = await buildServer({ configDir: path.join(root, 'cfg') });
    const writes: string[] = [];
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => (writes.push(String(chunk)), true));
    try {
      const own = await real.server.inject({ method: 'POST', url: '/api/client-log', payload: { kind: 'lib-load', module: 'machine', message: 'boom' }, headers: { origin: 'http://localhost:4850' } });
      expect(own.statusCode).toBe(204);
      expect(writes.join('')).toContain('[client] lib-load module=machine: boom');
      const foreign = await real.server.inject({ method: 'POST', url: '/api/client-log', payload: { kind: 'lib-load', message: 'forged' }, headers: { origin: 'https://evil.example' } });
      expect(foreign.statusCode).toBeGreaterThanOrEqual(400);
      expect(writes.join('')).not.toContain('forged');
    } finally {
      spy.mockRestore();
      await real.server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
