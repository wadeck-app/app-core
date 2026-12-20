import { markDown, markReachable, markReconnecting } from './serverLink.js';

// A restart of app-core lasts a few seconds: the browser gets a reset (fetch rejects with a TypeError) or the dev proxy answers 502/503/504.
// Growing delays, about 10 s in all, each one jittered so the N sources of a page do not hit the server in the same instant.
export const RETRY_DELAYS_MS = [250, 500, 1000, 2000, 3000, 3000] as const;

const RESTART_STATUSES = new Set([502, 503, 504]);

const jitter = (ms: number): number => Math.round(ms * (0.8 + Math.random() * 0.4));

// Only a read is repeated. A POST/PUT/PATCH/DELETE whose answer was lost may have been applied: repeating it could create twice or act twice,
// and the user must decide. The fetcher has no abort signal, so a retry of an unmounted page runs to its end (at most ~10 s, one GET at a time).
export const isIdempotent = (method: string): boolean => method === 'GET' || method === 'HEAD';

export async function fetchWithRetry(path: string, init: RequestInit & { method?: string }): Promise<Response> {
  const retry = isIdempotent(init.method ?? 'GET');
  for (let attempt = 0; ; attempt += 1) {
    const delay = RETRY_DELAYS_MS[attempt];
    let failure: unknown;
    let res: Response | undefined;
    try {
      res = await fetch(path, init);
    } catch (err) {
      // Only a network failure (TypeError) is a restart; anything else (an abort, a bug) reaches the caller as it is.
      if (!(err instanceof TypeError)) {
        throw err;
      }
      failure = err;
    }
    if (res !== undefined && !RESTART_STATUSES.has(res.status)) {
      markReachable();
      return res;
    }
    if (!retry) {
      if (res !== undefined) {
        return res;
      }
      throw failure;
    }
    if (delay === undefined) {
      // Budget used: the original answer or error, nothing swallowed.
      markDown();
      if (res !== undefined) {
        return res;
      }
      throw failure;
    }
    markReconnecting();
    await new Promise<void>((resolve) => setTimeout(resolve, jitter(delay)));
  }
}
