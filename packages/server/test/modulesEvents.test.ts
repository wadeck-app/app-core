import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer } from '../src/server.js';
import { fixtureManifest } from './fixtureManifests.js';

// The shell used to poll GET /api/modules with a backoff (2 s up to 60 s): an updated module showed up late. The server now says when the
// list changed, and the shell asks for it at once.
describe('GET /api/events/modules (the module list changed)', () => {
  let dir: string;
  let app: AppCoreServer;
  let baseUrl: string;

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-events-'));
    app = await buildServer({ configDir: path.join(dir, 'cfg') });
    await app.server.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP address');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await app.server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // Reads the stream until `done` accepts what came, or fails with what did come after 5 s.
  async function readUntil(response: Response, done: (text: string) => boolean): Promise<string> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const deadline = Date.now() + 5000;
    while (!done(text)) {
      if (Date.now() > deadline) {
        throw new Error(`the event stream did not say what was expected within 5 s; it said: ${JSON.stringify(text)}`);
      }
      const chunk = await Promise.race([reader.read(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no event within 5 s; so far: ${JSON.stringify(text)}`)), 5000))]);
      if (chunk.done) {
        break;
      }
      text += decoder.decode(chunk.value);
    }
    await reader.cancel();
    return text;
  }

  it('answers as an event stream and says "modules" when a module is registered', async () => {
    const controller = new AbortController();
    const response = await fetch(`${baseUrl}/api/events/modules`, { signal: controller.signal });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    // The stream is open (the first line says so) before the module is registered.
    const reading = readUntil(response, (text) => text.includes('event: modules'));
    const registered = await fetch(`${baseUrl}/api/modules/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'module-a', source: { type: 'file', path: fixtureManifest('app-module-minimal') } }),
    });
    expect(registered.status).toBe(201);
    const text = await reading;
    expect(text).toMatch(/event: modules\ndata: \d+\n\n/);
    controller.abort();
  });

  it('says it again when the module is removed', async () => {
    await fetch(`${baseUrl}/api/modules/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'module-a', source: { type: 'file', path: fixtureManifest('app-module-minimal') } }),
    });
    const response = await fetch(`${baseUrl}/api/events/modules`);
    const reading = readUntil(response, (text) => text.includes('event: modules'));
    const removed = await fetch(`${baseUrl}/api/modules/unregister`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'module-a' }) });
    expect(removed.status).toBe(200);
    expect(await reading).toContain('event: modules');
  });

  it('does not keep the server from closing while a client is connected', async () => {
    const response = await fetch(`${baseUrl}/api/events/modules`);
    expect(response.status).toBe(200);
    // afterEach closes the server with the stream still open: it must not hang (the test times out otherwise).
  });
});
