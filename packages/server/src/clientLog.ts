import type { FastifyInstance } from 'fastify';

// What the shell reports about itself: a lib that failed to load, a page that failed to render. The browser console is gone with the tab; the log of
// this server stays. One line per report, bounded in size and in rate (a page in a render loop must not fill the log).
export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_PER_MINUTE = 60;
const KINDS = ['lib-load', 'render'] as const;
type Kind = (typeof KINDS)[number];

export interface ClientLogOptions {
  // Where a line goes (default: stderr, which `orch job <name> logs` shows).
  write?: (line: string) => void;
  now?: () => number;
}

interface Report {
  kind?: unknown;
  module?: unknown;
  message?: unknown;
}

// One line: no line break survives, so a report cannot forge another log line.
const oneLine = (text: string): string => text.replace(/[\r\n]+/g, ' ').trim();

export async function clientLogRoutes(app: FastifyInstance, options: ClientLogOptions = {}): Promise<void> {
  const write = options.write ?? ((line: string) => void process.stderr.write(line));
  const now = options.now ?? Date.now;
  let windowStart = now();
  let count = 0;
  let dropped = 0;

  app.post('/api/client-log', async (request, reply) => {
    const body = (request.body ?? {}) as Report;
    if (typeof body.message !== 'string' || body.message === '') {
      return reply.code(400).send({ error: 'bad-report', message: 'The report needs a non-empty "message" (string); "kind" is one of: lib-load, render; "module" is the module id when there is one.' });
    }
    if (typeof body.kind !== 'string' || !(KINDS as readonly string[]).includes(body.kind)) {
      return reply.code(400).send({ error: 'bad-report', message: 'The "kind" of the report must be one of: lib-load, render.' });
    }
    const current = now();
    if (current - windowStart >= 60_000) {
      if (dropped > 0) {
        write(`[client] dropped ${dropped} report(s) over the last minute (more than ${MAX_PER_MINUTE} per minute)\n`);
      }
      windowStart = current;
      count = 0;
      dropped = 0;
    }
    if (count >= MAX_PER_MINUTE) {
      // Said once, when the first one is dropped; the total follows when the minute ends.
      if (dropped === 0) {
        write(`[client] dropped reports: more than ${MAX_PER_MINUTE} in a minute, the next ones of this minute are not written\n`);
      }
      dropped += 1;
      return reply.code(204).send();
    }
    count += 1;
    const message = oneLine(body.message);
    const text = message.length > MAX_MESSAGE_LENGTH ? `${message.slice(0, MAX_MESSAGE_LENGTH)} (cut)` : message;
    const module = typeof body.module === 'string' && body.module !== '' ? ` module=${oneLine(body.module).slice(0, 100)}` : '';
    write(`[client] ${body.kind as Kind}${module}: ${text}\n`);
    return reply.code(204).send();
  });
}
