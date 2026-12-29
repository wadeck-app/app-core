import { markDown, markReachable, markReconnecting } from './serverLink.js';

// A restart of app-core lasts a few seconds, but the Vite dev server (5173, the proxy of the shell on the dev profile) restarts itself on a new dsl and
// answers nothing for 37 to 77 s (measured in the log of the app-core-dev job, 2026-12-21): the browser gets a reset (fetch rejects with a TypeError) or the
// proxy answers 502/503/504. Growing delays, about 95 s in all (the yellow notice of serverLink.ts says app-core is being waited for the whole time), each one
// jittered so the N sources of a page do not hit the server in the same instant.
export const RETRY_DELAYS_MS = [250, 500, 1000, 2000, 3000, 3000, ...Array.from({ length: 17 }, () => 5000)] as const;

const BUDGET_S = Math.round(RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0) / 1000);

const RESTART_STATUSES = new Set([502, 503, 504]);

// Set by app-core itself on an answer that means "not ready yet, ask again" (the dev:all front, a reload that outlasts the server's wait).
// The same name in scripts/front/front.mjs and server/src/server.ts.
const UNAVAILABLE_HEADER = 'x-app-core-unavailable';

// A module's backend may answer 502/503/504 itself (its daemon is stopped): that JSON is the answer the page must show. A restart is one of
// these statuses from app-core (marked) or from a proxy in front of it, which answers no JSON.
const isRestart = (res: Response): boolean =>
  RESTART_STATUSES.has(res.status) && (res.headers.has(UNAVAILABLE_HEADER) || !(res.headers.get('content-type') ?? '').includes('json'));

const jitter =(ms: number): number => Math.round(ms * (0.8 + Math.random() * 0.4));

// Only a read is repeated. A POST/PUT/PATCH/DELETE whose answer was lost may have been applied: repeating it could create twice or act twice,
// and the user must decide. The fetcher has no abort signal, so a retry of an unmounted page runs to its end (at most ~95 s, one GET at a time).
export const isIdempotent = (method: string): boolean => method === 'GET' || method === 'HEAD';

export async function fetchWithRetry(path: string, init: RequestInit & { method?: string }): Promise<Response> {
  const retry = isIdempotent(init.method ?? 'GET');
  const label = `${init.method ?? 'GET'} ${path}`;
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
    if (res !== undefined && !isRestart(res)) {
      markReachable();
      return res;
    }
    if (!retry) {
      if (res !== undefined) {
        return res;
      }
      throw failure;
    }
    const why = res !== undefined ? `answered ${res.status}` : failure instanceof Error ? failure.message : String(failure);
    if (delay === undefined) {
      // Budget used: the original answer or error, nothing swallowed.
      console.warn(`[shell] ${label}: ${why}, gave up after ${attempt + 1} attempts (~${BUDGET_S} s): app-core did not come back, check that it is running (its log says why).`);
      markDown();
      if (res !== undefined) {
        return res;
      }
      throw failure;
    }
    // One line per request (a page has several), not one per attempt.
    if (attempt === 0) {
      console.warn(`[shell] ${label}: ${why}, retrying for up to ${BUDGET_S} s (app-core is probably restarting).`);
    }
    markReconnecting();
    await new Promise<void>((resolve) => setTimeout(resolve, jitter(delay)));
  }
}
