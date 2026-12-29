import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetcher } from './fetcher.js';
import { RETRY_DELAYS_MS } from './fetchRetry.js';
import { getServerLink, resetServerLink } from './serverLink.js';

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const down = (): Response => new Response('', { status: 503 });

describe('fetcher: rides out a restart of app-core', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetServerLink();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('retries a GET after a network error and returns the data', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(json({ ok: 1 }));
    vi.stubGlobal('fetch', f);
    const p = fetcher('GET /api/modules/a/x');
    await vi.advanceTimersByTimeAsync(0);
    expect(getServerLink()).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(2);
    expect(getServerLink()).toBe('ok');
  });

  it('retries 503 twice then gets the 200', async () => {
    const f = vi.fn().mockResolvedValueOnce(down()).mockResolvedValueOnce(down()).mockResolvedValueOnce(json([1]));
    vi.stubGlobal('fetch', f);
    const p = fetcher('GET /api/modules/a/x');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await p).toEqual([1]);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("hands a module's own JSON 503 to the page at once", async () => {
    const f = vi.fn(async () => json({ error: 'daemon-not-running', message: 'daemon is not running' }, 503));
    vi.stubGlobal('fetch', f);
    await expect(fetcher('GET /api/modules/a/x')).rejects.toMatchObject({ status: 503, message: 'daemon is not running' });
    expect(f).toHaveBeenCalledTimes(1);
    expect(getServerLink()).toBe('ok');
  });

  it('retries a JSON 503 that app-core marks as its own', async () => {
    const marked = new Response('{"error":"app-core is restarting"}', { status: 503, headers: { 'content-type': 'application/json', 'x-app-core-unavailable': '1' } });
    const f = vi.fn().mockResolvedValueOnce(marked).mockResolvedValueOnce(json([1]));
    vi.stubGlobal('fetch', f);
    const p = fetcher('GET /api/modules/a/x');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toEqual([1]);
  });

  it('never retries a POST, a 404 or a 500', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', f);
    await expect(fetcher('POST /api/modules/a/x', undefined, {})).rejects.toThrow(TypeError);
    expect(f).toHaveBeenCalledTimes(1);
    const g = vi.fn(async () => json({ error: 'nope', message: 'nope' }, 404));
    vi.stubGlobal('fetch', g);
    await expect(fetcher('GET /api/modules/a/x')).rejects.toMatchObject({ status: 404 });
    expect(g).toHaveBeenCalledTimes(1);
    const h = vi.fn(async () => new Response('', { status: 500 }));
    vi.stubGlobal('fetch', h);
    await expect(fetcher('GET /api/modules/a/x')).rejects.toMatchObject({ status: 500 });
    expect(h).toHaveBeenCalledTimes(1);
    const p503 = vi.fn(async () => down());
    vi.stubGlobal('fetch', p503);
    await expect(fetcher('POST /api/modules/a/x', undefined, {})).rejects.toMatchObject({ status: 503 });
    expect(p503).toHaveBeenCalledTimes(1);
  });

  // The Vite dev server restarts itself on a new dsl: its log shows 37 s, 42 s and 77 s without an answer on 5173 (orch job app-core-dev logs).
  it('rides out an outage of 80 s (a restart of the dev server) without handing an error to the page', async () => {
    let up = false;
    const f = vi.fn(async () => (up ? json({ ok: 1 }) : Promise.reject(new TypeError('Failed to fetch'))));
    vi.stubGlobal('fetch', f);
    const p = fetcher('GET /api/modules/a/x');
    await vi.advanceTimersByTimeAsync(80_000);
    expect(getServerLink()).toBe('reconnecting');
    up = true;
    await vi.advanceTimersByTimeAsync(6000);
    expect(await p).toEqual({ ok: 1 });
    expect(getServerLink()).toBe('ok');
  });

  it('logs the first retry of a request, and the end of the budget, naming the request and why', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const p = fetcher('GET /api/modules/a/x');
    const assertion = expect(p).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(120_000);
    await assertion;
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/GET \/api\/modules\/a\/x.*Failed to fetch.*retrying for up to \d+ s/);
    expect(lines[1]).toMatch(/GET \/api\/modules\/a\/x.*gave up after \d+ attempts/);
    warn.mockRestore();
  });

  it('gives the original error once the budget is used, and says the link is down', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', f);
    const p = fetcher('GET /api/modules/a/x');
    const assertion = expect(p).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(120_000);
    await assertion;
    expect(f).toHaveBeenCalledTimes(RETRY_DELAYS_MS.length + 1);
    expect(getServerLink()).toBe('down');
  });

  it('gives the 503 answer as today when the budget is used', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => down()));
    const p = fetcher('GET /api/modules/a/x');
    const assertion = expect(p).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(120_000);
    await assertion;
  });
});
