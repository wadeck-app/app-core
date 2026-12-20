import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer } from '../src/server.js';

// A module answers binary content (an image) through registerRoute: the handler gets the Fastify reply,
// so it sends a Buffer or a stream with its own content type.
describe('registerRoute handlers can answer binary content', () => {
  let dir: string;
  let app: AppCoreServer;
  let baseUrl: string;
  // PNG signature followed by bytes that are not valid UTF-8.
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0x80]);

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-bin-'));
    fs.mkdirSync(path.join(dir, 'api-backend'));
    fs.writeFileSync(path.join(dir, 'image.png'), bytes);
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify({
        id: 'bin',
        version: '1.0.0',
        backendEntryPath: './api-backend/backend.mjs',
        extensionPoints: [{ kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Badge', label: 'x' } } }],
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'api-backend', 'backend.mjs'),
      `import * as fs from 'node:fs';
const file = ${JSON.stringify(path.join(dir, 'image.png'))};
export default function (ctx) {
  ctx.registerRoute('GET', '/buffer', (_req, reply) => reply.type('image/png').send(fs.readFileSync(file)));
  ctx.registerRoute('GET', '/stream', (_req, reply) => reply.type('image/png').header('Cache-Control', 'private, max-age=60').send(fs.createReadStream(file)));
}\n`,
    );
    app = await buildServer({ configDir: path.join(dir, 'cfg') });
    await app.server.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP address');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    const res = await fetch(`${baseUrl}/api/modules/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'bin', source: { type: 'file', path: path.join(dir, 'manifest.json') } }),
    });
    expect(res.status).toBe(201);
  });

  afterEach(async () => {
    await app.server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('sends a Buffer byte for byte, with its content type, an ETag and a 304 on the second ask', async () => {
    const res = await fetch(`${baseUrl}/api/modules/bin/buffer`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
    const etag = res.headers.get('etag');
    expect(etag).not.toBeNull();
    const again = await fetch(`${baseUrl}/api/modules/bin/buffer`, { headers: { 'If-None-Match': etag ?? '' } });
    expect(again.status).toBe(304);
  });

  it('sends a stream byte for byte and keeps the Cache-Control the module set', async () => {
    const res = await fetch(`${baseUrl}/api/modules/bin/stream`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe('private, max-age=60');
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
  });
});
