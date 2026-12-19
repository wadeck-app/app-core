import type { FastifyInstance } from 'fastify';

// A small random wait (0 to 500 ms by default) before every request of the server, the modules' routes included: the user's order (2026-12-19),
// so that a page never relies on an answer being instant and the races of the views show up in daily use. APP_CORE_REQUEST_JITTER_MAX_MS sets the
// maximum in milliseconds; 0 turns it off (the server tests do).

const JITTER_ENV = 'APP_CORE_REQUEST_JITTER_MAX_MS';
const DEFAULT_MAX_MS = 500;
// A bound, so a typo (an extra zero, microseconds taken for milliseconds) does not make the whole server unusable.
const LIMIT_MS = 60_000;

export function jitterMaxFrom(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[JITTER_ENV];
  if (raw === undefined) {
    return DEFAULT_MAX_MS;
  }
  if (!/^\d+$/.test(raw) || Number(raw) > LIMIT_MS) {
    throw new Error(`${JITTER_ENV} is "${raw}": expected a whole number of milliseconds from 0 to ${LIMIT_MS} (0 turns the wait off, unset means ${DEFAULT_MAX_MS}).`);
  }
  return Number(raw);
}

export interface JitterOptions {
  maxMs: number;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export function registerRequestJitter(server: FastifyInstance, options: JitterOptions): void {
  const { maxMs } = options;
  if (maxMs <= 0) {
    return;
  }
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  // First hook of the server: it also delays the answers of the request guard and of the routes that do not exist.
  server.addHook('onRequest', async () => {
    await sleep(Math.floor(random() * (maxMs + 1)));
  });
}
