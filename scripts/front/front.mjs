// Stable front of app-core: listens on the public port and forwards to the app server on an internal port, so a restart of the
// server is a wait (bounded) for the user and not an error. HTTP, SSE and WebSocket upgrade; node:http only.
//
// While the upstream refuses the connection the request is held and tried again (nothing reached the upstream, so the whole request,
// body included, is still unread here). After the wait (waitMs) the answer is a 503 JSON that says so.
// A request the upstream received is never sent again, except a GET/HEAD/OPTIONS reset before any answer (reading changes nothing):
// a write may have been applied, the client gets a 502 JSON saying so.
// An SSE stream whose upstream drops is ended (not cut): the EventSource reconnects, and that request is held like any other.
import http from 'node:http';
import net from 'node:net';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const UPSTREAM_HOST = '127.0.0.1';

/**
 * @param {{ port: number, upstreamPort: number, host?: string, waitMs?: number, retryMs?: number, log?: (line: string) => void }} options
 * @returns {Promise<{ port: number, close: () => Promise<void> }>}
 */
export async function createFront({ port, upstreamPort, host = '127.0.0.1', waitMs = 15_000, retryMs = 100, log = (line) => console.log(line) }) {
  if (!Number.isInteger(upstreamPort) || upstreamPort <= 0) {
    throw new Error(`front: upstreamPort must be a port number, got ${upstreamPort}. Pass the internal port the app server listens on.`);
  }
  let closing = false;
  // Everything in flight, so a close can answer it.
  const holds = new Set();
  const tunnels = new Set();
  let outageSince;
  let heldDuringOutage = 0;

  function noteUnreachable(code) {
    if (outageSince !== undefined) return;
    outageSince = Date.now();
    heldDuringOutage = 0;
    log(`[front] the app server on ${UPSTREAM_HOST}:${upstreamPort} does not answer (${code}): holding requests for up to ${waitMs / 1000} s.`);
  }
  function noteReachable() {
    if (outageSince === undefined) return;
    log(`[front] the app server answers again after ${((Date.now() - outageSince) / 1000).toFixed(1)} s; ${heldDuringOutage} held request(s) served.`);
    outageSince = undefined;
  }
  const unavailable = (code) => ({
    error: `app-core is restarting: the app server on ${UPSTREAM_HOST}:${upstreamPort} did not answer (${code}) for ${waitMs / 1000} s. Retry in a few seconds; if it persists the server did not come back: read its log (the [server] lines of dev:all, or the output of serve).`,
    reason: code,
  });

  function sendJson(res, status, body) {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text), 'retry-after': '2', 'x-app-core-unavailable': '1', connection: 'close' });
    res.end(text);
  }

  function handle(req, res) {
    const deadline = Date.now() + waitMs;
    let cancelled = false;
    let timer;
    let upreq;
    let lastCode = 'ECONNREFUSED';
    let counted = false;
    const hold = {
      abort: () => {
        cancelled = true;
        clearTimeout(timer);
        upreq?.destroy();
        sendJson(res, 503, { ...unavailable(lastCode), error: 'app-core is shutting down its front: retry in a few seconds.' });
      },
    };
    holds.add(hold);
    res.on('close', () => {
      holds.delete(hold);
      if (res.writableFinished) return;
      cancelled = true;
      clearTimeout(timer);
      upreq?.destroy();
    });

    function retryOrFail(code) {
      lastCode = code;
      if (cancelled) return;
      if (Date.now() + retryMs > deadline) {
        sendJson(res, 503, unavailable(code));
        return;
      }
      if (!counted) {
        counted = true;
        heldDuringOutage += 1;
      }
      noteUnreachable(code);
      timer = setTimeout(attempt, retryMs);
    }

    function attempt() {
      if (cancelled) return;
      let connected = false;
      let answered = false;
      upreq = http.request({ host: UPSTREAM_HOST, port: upstreamPort, method: req.method, path: req.url, headers: req.headers, agent: false });
      const onConnect = () => {
        connected = true;
        noteReachable();
        // The body is read only now: until the connection exists nothing of the request was consumed, so a refusal can be retried whole.
        req.pipe(upreq);
      };
      upreq.on('socket', (socket) => (socket.connecting ? socket.once('connect', onConnect) : onConnect()));
      upreq.on('response', (up) => {
        answered = true;
        const isSse = String(up.headers['content-type'] ?? '').startsWith('text/event-stream');
        res.writeHead(up.statusCode ?? 502, up.statusMessage, up.rawHeaders);
        up.pipe(res);
        up.on('error', () => {});
        up.on('close', () => {
          if (up.complete) return;
          if (isSse) res.end();
          else res.destroy();
        });
      });
      upreq.on('error', (err) => {
        if (cancelled || answered) return;
        const code = err.code ?? 'ERROR';
        if (!connected) {
          retryOrFail(code);
          return;
        }
        if (SAFE_METHODS.has(req.method ?? 'GET')) {
          retryOrFail(code);
          return;
        }
        sendJson(res, 502, {
          error: `app-core dropped the connection (${code}) while handling ${req.method} ${req.url}. The request was not replayed because it may have been applied: check its effect, then send it again.`,
          reason: code,
        });
      });
    }
    attempt();
  }

  function handleUpgrade(req, client, head) {
    const deadline = Date.now() + waitMs;
    let cancelled = false;
    let timer;
    let upstream;
    let lastCode = 'ECONNREFUSED';
    const tunnel = {
      abort: () => {
        cancelled = true;
        clearTimeout(timer);
        upstream?.destroy();
        client.destroy();
      },
    };
    tunnels.add(tunnel);
    client.on('error', () => {});
    client.on('close', () => {
      tunnels.delete(tunnel);
      cancelled = true;
      clearTimeout(timer);
      upstream?.destroy();
    });
    client.pause();

    function attempt() {
      if (cancelled) return;
      upstream = net.connect({ host: UPSTREAM_HOST, port: upstreamPort });
      upstream.on('error', (err) => {
        lastCode = err.code ?? 'ERROR';
        if (cancelled || upstream.__connected) {
          client.destroy();
          return;
        }
        if (Date.now() + retryMs > deadline) {
          const text = JSON.stringify(unavailable(lastCode));
          client.end(`HTTP/1.1 503 Service Unavailable\r\ncontent-type: application/json; charset=utf-8\r\ncontent-length: ${Buffer.byteLength(text)}\r\nconnection: close\r\n\r\n${text}`);
          return;
        }
        noteUnreachable(lastCode);
        timer = setTimeout(attempt, retryMs);
      });
      upstream.on('connect', () => {
        upstream.__connected = true;
        noteReachable();
        let headText = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
        for (let i = 0; i < req.rawHeaders.length; i += 2) headText += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
        upstream.write(`${headText}\r\n`);
        if (head.length > 0) upstream.write(head);
        client.pipe(upstream);
        upstream.pipe(client);
        client.resume();
      });
      upstream.on('close', () => {
        if (upstream.__connected) client.destroy();
      });
    }
    attempt();
  }

  const server = http.createServer(handle);
  server.on('upgrade', handleUpgrade);
  server.on('clientError', (_err, socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', (err) => reject(new Error(`front: cannot listen on ${host}:${port} (${err.code ?? err.message}). ${err.code === 'EADDRINUSE' ? 'Another process uses it: stop it, or pick another port.' : ''}`.trim())));
    server.listen(port, host, resolve);
  });

  return {
    port: server.address().port,
    async close() {
      if (closing) return;
      closing = true;
      for (const hold of [...holds]) hold.abort();
      for (const tunnel of [...tunnels]) tunnel.abort();
      await new Promise((resolve) => setTimeout(resolve, 20));
      await new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
