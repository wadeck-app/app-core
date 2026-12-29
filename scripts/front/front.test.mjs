import http from 'node:http';
import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createFront } from './front.mjs';

const cleanups = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()();
});

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function freePort() {
  const probe = net.createServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  return port;
}

// An upstream on a given port (0 = any). Tracks its sockets so a "restart" is abrupt, like a killed process.
async function startUpstream(handler, port = 0, onUpgrade) {
  const sockets = new Set();
  const server = http.createServer(handler);
  if (onUpgrade) server.on('upgrade', onUpgrade);
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  const stop = () => new Promise((done) => { for (const s of sockets) s.destroy(); server.close(() => done()); });
  cleanups.push(stop);
  return { port: server.address().port, stop };
}

async function startFront(upstreamPort, options = {}) {
  const front = await createFront({ port: 0, upstreamPort, waitMs: 3000, retryMs: 20, log: () => {}, ...options });
  cleanups.push(() => front.close());
  return front;
}

function request(port, { method = 'GET', path = '/', body, headers } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, host: '127.0.0.1', method, path, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

describe('front: forwarding', () => {
  it('forwards method, path, headers and body, and returns status, headers and body', async () => {
    const up = await startUpstream((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        res.writeHead(201, { 'x-seen': `${req.method} ${req.url} ${req.headers['x-in']}` });
        res.end(Buffer.concat(chunks).toString().toUpperCase());
      });
    });
    const front = await startFront(up.port);
    const res = await request(front.port, { method: 'POST', path: '/a?b=1', body: 'hello', headers: { 'x-in': 'yes' } });
    expect(res).toMatchObject({ status: 201, text: 'HELLO' });
    expect(res.headers['x-seen']).toBe('POST /a?b=1 yes');
  });
});

describe('front: upstream down', () => {
  it('holds a request until the upstream listens again, then serves it', async () => {
    const port = await freePort();
    const front = await startFront(port);
    const pending = request(front.port, { path: '/late' });
    await sleep(150);
    await startUpstream((req, res) => res.end(`served ${req.url}`), port);
    expect(await pending).toMatchObject({ status: 200, text: 'served /late' });
  });

  it('keeps the body of a held POST (refused connections replay the whole request)', async () => {
    const port = await freePort();
    const front = await startFront(port);
    const pending = request(front.port, { method: 'POST', body: 'payload-1234' });
    await sleep(150);
    await startUpstream((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => res.end(Buffer.concat(chunks).toString()));
    }, port);
    expect((await pending).text).toBe('payload-1234');
  });

  it('answers 503 JSON naming the reason and the restart once the wait is over', async () => {
    const port = await freePort();
    const front = await startFront(port, { waitMs: 250 });
    const started = Date.now();
    const res = await request(front.port);
    expect(Date.now() - started).toBeGreaterThanOrEqual(240);
    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.headers['retry-after']).toBeDefined();
    // The shell retries a JSON 503 only with this header (frontend-shell/src/http/fetchRetry.ts).
    expect(res.headers['x-app-core-unavailable']).toBe('1');
    const body = JSON.parse(res.text);
    expect(body.reason).toBe('ECONNREFUSED');
    expect(body.error).toMatch(/restarting/i);
    expect(body.error).toContain(String(port));
  });

  it('stops retrying for a client that left', async () => {
    const port = await freePort();
    const front = await startFront(port);
    const req = http.request({ port: front.port, host: '127.0.0.1', agent: false });
    req.on('error', () => {});
    req.end();
    await sleep(100);
    req.destroy();
    await sleep(100);
    let hits = 0;
    await startUpstream((_req, res) => { hits += 1; res.end('x'); }, port);
    await sleep(200);
    expect(hits).toBe(0);
  });

  it('answers 503 to the held requests when the front closes', async () => {
    const port = await freePort();
    const front = await createFront({ port: 0, upstreamPort: port, waitMs: 5000, retryMs: 20, log: () => {} });
    const pending = request(front.port);
    await sleep(100);
    await front.close();
    expect((await pending).status).toBe(503);
  });
});

describe('front: upstream drops a request already sent', () => {
  it('never replays a POST the upstream received: 502 JSON, one connection only', async () => {
    let connections = 0;
    const up = await startUpstream(() => {});
    // Replace the handler: accept the request then reset the socket.
    const port = await freePort();
    await up.stop();
    const server = net.createServer((s) => { connections += 1; s.once('data', () => s.destroy()); });
    await new Promise((done) => server.listen(port, '127.0.0.1', done));
    cleanups.push(() => new Promise((done) => server.close(done)));
    const front = await startFront(port);
    const res = await request(front.port, { method: 'POST', body: 'write' });
    expect(res.status).toBe(502);
    expect(JSON.parse(res.text).error).toMatch(/not replayed|not sent again/i);
    expect(connections).toBe(1);
  });

  it('replays a GET the upstream reset before any answer', async () => {
    const port = await freePort();
    let connections = 0;
    const raw = net.createServer((s) => {
      connections += 1;
      if (connections === 1) s.once('data', () => s.destroy());
      else s.once('data', () => s.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok'));
    });
    await new Promise((done) => raw.listen(port, '127.0.0.1', done));
    cleanups.push(() => new Promise((done) => raw.close(done)));
    const front = await startFront(port);
    expect(await request(front.port)).toMatchObject({ status: 200, text: 'ok' });
    expect(connections).toBe(2);
  });
});

describe('front: SSE', () => {
  it('ends the client stream when the upstream drops, and holds the reconnection until it is back', async () => {
    const up = await startUpstream((req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: one\n\n');
    });
    const front = await startFront(up.port);
    const events = await new Promise((resolve, reject) => {
      const req = http.get({ port: front.port, host: '127.0.0.1', agent: false }, (res) => {
        let text = '';
        res.on('data', (c) => { text += c; if (text.includes('one')) up.stop(); });
        res.on('end', () => resolve(text));
        res.on('error', reject);
        res.on('aborted', () => reject(new Error('the client stream was cut instead of ended')));
      });
      req.on('error', reject);
    });
    expect(events).toContain('data: one');
    const pending = request(front.port, { path: '/events' });
    await sleep(100);
    await startUpstream((req, res) => res.end('back'), up.port);
    expect((await pending).text).toBe('back');
  });

  it('streams events as they come (no buffering of the response)', async () => {
    let write;
    const up = await startUpstream((req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(':open\n\n');
      write = (t) => res.write(t);
    });
    const front = await startFront(up.port);
    const got = [];
    await new Promise((resolve) => {
      http.get({ port: front.port, host: '127.0.0.1', agent: false }, (res) => {
        res.on('data', (c) => {
          got.push(c.toString());
          if (got.length === 1) write('data: later\n\n');
          else resolve();
        });
      });
    });
    expect(got.join('')).toContain('data: later');
  });
});

describe('front: WebSocket upgrade', () => {
  const echoUpgrade = (req, socket) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    socket.on('data', (d) => socket.write(`echo:${d}`));
    socket.on('error', () => {});
  };

  function upgrade(port) {
    return new Promise((resolve, reject) => {
      const req = http.request({ port, host: '127.0.0.1', agent: false, headers: { Connection: 'Upgrade', Upgrade: 'websocket' } });
      req.on('upgrade', (res, socket) => resolve({ status: res.statusCode, socket }));
      req.on('response', (res) => { res.resume(); resolve({ status: res.statusCode, socket: undefined }); });
      req.on('error', reject);
      req.end();
    });
  }

  it('tunnels both ways', async () => {
    const up = await startUpstream(() => {}, 0, echoUpgrade);
    const front = await startFront(up.port);
    const { status, socket } = await upgrade(front.port);
    expect(status).toBe(101);
    const reply = new Promise((done) => socket.once('data', (d) => done(d.toString())));
    socket.write('ping');
    expect(await reply).toBe('echo:ping');
    socket.destroy();
  });

  it('holds the upgrade until the upstream is back', async () => {
    const port = await freePort();
    const front = await startFront(port);
    const pending = upgrade(front.port);
    await sleep(150);
    await startUpstream(() => {}, port, echoUpgrade);
    const { status, socket } = await pending;
    expect(status).toBe(101);
    socket.destroy();
  });

  it('closes the client side when the upstream drops', async () => {
    const up = await startUpstream(() => {}, 0, echoUpgrade);
    const front = await startFront(up.port);
    const { socket } = await upgrade(front.port);
    const closed = new Promise((done) => socket.once('close', done));
    await up.stop();
    await closed;
  });

  it('answers 503 on the socket when the upstream stays down', async () => {
    const port = await freePort();
    const front = await startFront(port, { waitMs: 200 });
    const { status } = await upgrade(front.port);
    expect(status).toBe(503);
  });
});
