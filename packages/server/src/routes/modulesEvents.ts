import type { FastifyInstance } from 'fastify';
import type { ModuleManager } from '../modules/loader.js';

// The shell used to poll GET /api/modules with a backoff of 2 s up to 60 s, so an updated module (hot reload) showed up seconds, at worst a
// minute, late. This stream says "the list changed" the moment it does; the shell then asks for the list at once. It carries no data: the list
// stays one source of truth (GET /api/modules). The shell keeps its poll as the fallback for a dropped stream.
export interface ModulesEventsOptions {
  manager: ModuleManager;
  // Comment line sent while nothing changes, so a proxy or the browser does not drop an idle stream.
  heartbeatMs?: number;
  // Changes closer than this are one event (a module loading fires several).
  coalesceMs?: number;
}

export const MODULES_EVENTS_PATH = '/api/events/modules';

export async function modulesEventsRoutes(server: FastifyInstance, options: ModulesEventsOptions): Promise<void> {
  const heartbeatMs = options.heartbeatMs ?? 20_000;
  const coalesceMs = options.coalesceMs ?? 25;
  const clients = new Set<{ write: (chunk: string) => void; end: () => void }>();
  let counter = 0;
  let pending: ReturnType<typeof setTimeout> | undefined;

  const stopListening = options.manager.onChange(() => {
    if (pending !== undefined) {
      return;
    }
    pending = setTimeout(() => {
      pending = undefined;
      counter += 1;
      for (const client of clients) {
        client.write(`event: modules\ndata: ${counter}\n\n`);
      }
    }, coalesceMs);
  });

  server.get(MODULES_EVENTS_PATH, (req, reply) => {
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    // The first line makes the headers leave now, and tells the browser how long to wait before it reconnects.
    raw.write('retry: 1000\n: connected\n\n');
    const client = {
      write: (chunk: string) => {
        if (!raw.destroyed) {
          raw.write(chunk);
        }
      },
      end: () => raw.end(),
    };
    clients.add(client);
    const heartbeat = setInterval(() => client.write(': keep-alive\n\n'), heartbeatMs);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      clients.delete(client);
    });
  });

  // A stream left open would keep the server from closing.
  server.addHook('onClose', async () => {
    stopListening();
    clearTimeout(pending);
    for (const client of clients) {
      client.end();
    }
    clients.clear();
  });
}
