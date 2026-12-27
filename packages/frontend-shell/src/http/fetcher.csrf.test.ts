import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetcher } from './fetcher.js';

// The PIN dialog is not under test: the elevation is granted at once.
vi.mock('../auth/session/elevation.js', () => ({ elevate: vi.fn(async () => undefined), choosePin: vi.fn(async () => undefined) }));
import { setModuleCsrfRoutes } from './csrf.js';

interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
}

// A fake server: GET /api/modules/agent-manager/csrf answers the token (a new one each time), POSTs answer what `writes` says in turn.
function fakeServer(writes: Array<{ status: number; body: unknown }>, tokenAnswer: () => Response = () => new Response(JSON.stringify({ header: 'x-csrf', token: `t${tokens.length + 1}` }), { status: 200 })) {
  const calls: Call[] = [];
  const queue = [...writes];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const call = { method: init.method ?? 'GET', path, headers: (init.headers ?? {}) as Record<string, string> };
      calls.push(call);
      if (call.method === 'GET' && path === '/api/modules/agent-manager/csrf') {
        const res = tokenAnswer();
        tokens.push('x');
        return res;
      }
      const next = queue.shift() ?? { status: 200, body: { ok: true } };
      return new Response(JSON.stringify(next.body), { status: next.status, headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

const tokens: string[] = [];

describe('fetcher: the CSRF token of a module that declares a csrf route', () => {
  beforeEach(() => {
    tokens.length = 0;
    setModuleCsrfRoutes([{ id: 'agent-manager', csrf: { route: '/csrf' } }, { id: 'plain' }]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setModuleCsrfRoutes([]);
  });

  it('fetches the token once and sends it in the header it names on every non-GET call to the module', async () => {
    const calls = fakeServer([]);
    await fetcher('POST /api/modules/agent-manager/sessions/1/stop', undefined, { a: 1 });
    await fetcher('DELETE /api/modules/agent-manager/sessions/2');
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/modules/agent-manager/csrf',
      'POST /api/modules/agent-manager/sessions/1/stop',
      'DELETE /api/modules/agent-manager/sessions/2',
    ]);
    expect(calls[1]!.headers['x-csrf']).toBe('t1');
    expect(calls[2]!.headers['x-csrf']).toBe('t1');
  });

  it('adds nothing to a GET, and nothing to a module that declares no csrf route', async () => {
    const calls = fakeServer([]);
    await fetcher('GET /api/modules/agent-manager/sessions');
    await fetcher('POST /api/modules/plain/things', undefined, {});
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /api/modules/agent-manager/sessions', 'POST /api/modules/plain/things']);
    expect(calls.every((c) => c.headers['x-csrf'] === undefined)).toBe(true);
  });

  // A module restarted behind a page left open, on a route that wants the PIN: the 401 comes first, the stale token is only seen on the repeat.
  it('fetches a new token again when the call repeated after the PIN answers 403 csrf-invalid', async () => {
    const calls = fakeServer([
      { status: 401, body: { error: 'elevation-required', message: 'PIN' } },
      { status: 403, body: { error: 'csrf-invalid', message: 'stale' } },
      { status: 200, body: { done: true } },
    ]);
    expect(await fetcher('POST /api/modules/agent-manager/guardrails/batch/grants', undefined, {})).toEqual({ done: true });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/modules/agent-manager/csrf',
      'POST /api/modules/agent-manager/guardrails/batch/grants',
      'POST /api/modules/agent-manager/guardrails/batch/grants',
      'GET /api/modules/agent-manager/csrf',
      'POST /api/modules/agent-manager/guardrails/batch/grants',
    ]);
  });

  it('fetches a new token and repeats the call once on 403 csrf-invalid', async () => {
    const calls = fakeServer([{ status: 403, body: { error: 'csrf-invalid', message: 'stale' } }, { status: 200, body: { done: true } }]);
    expect(await fetcher('POST /api/modules/agent-manager/sessions/1/stop', undefined, {})).toEqual({ done: true });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/modules/agent-manager/csrf',
      'POST /api/modules/agent-manager/sessions/1/stop',
      'GET /api/modules/agent-manager/csrf',
      'POST /api/modules/agent-manager/sessions/1/stop',
    ]);
    expect(calls[1]!.headers['x-csrf']).toBe('t1');
    expect(calls[3]!.headers['x-csrf']).toBe('t2');
  });

  it('also repeats on the nested refusal { ok: false, error: { code: "csrf-invalid" } } (the shape of agent-manager), and reads its message', async () => {
    const calls = fakeServer([
      { status: 403, body: { ok: false, error: { code: 'csrf-invalid', message: 'token not issued by this run', hint: 'reload' } } },
      { status: 200, body: { done: true } },
    ]);
    expect(await fetcher('POST /api/modules/agent-manager/x', undefined, {})).toEqual({ done: true });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
    expect(calls.filter((c) => c.path.endsWith('/csrf'))).toHaveLength(2);
  });

  it('shows the message of a nested error, not "[object Object]", when the repeat is refused too', async () => {
    fakeServer([
      { status: 403, body: { ok: false, error: { code: 'csrf-invalid', message: 'first' } } },
      { status: 403, body: { ok: false, error: { code: 'csrf-invalid', message: 'token not issued by this run' } } },
    ]);
    await expect(fetcher('POST /api/modules/agent-manager/x', undefined, {})).rejects.toMatchObject({ message: 'token not issued by this run', status: 403 });
  });

  it('does not repeat a nested csrf-required either', async () => {
    const calls = fakeServer([{ status: 403, body: { ok: false, error: { code: 'csrf-required', message: 'no token sent' } } }]);
    await expect(fetcher('POST /api/modules/agent-manager/x', undefined, {})).rejects.toMatchObject({ message: 'no token sent' });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('does not loop: a second csrf-invalid is an error with the status and the message of the module', async () => {
    const calls = fakeServer([
      { status: 403, body: { error: 'csrf-invalid', message: 'stale' } },
      { status: 403, body: { error: 'csrf-invalid', message: 'still stale' } },
    ]);
    await expect(fetcher('POST /api/modules/agent-manager/x', undefined, {})).rejects.toMatchObject({ message: 'still stale', status: 403 });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  it('leaves csrf-required to the caller: no repeat, the module message as it is', async () => {
    const calls = fakeServer([{ status: 403, body: { error: 'csrf-required', message: 'no token sent' } }]);
    await expect(fetcher('POST /api/modules/agent-manager/x', undefined, {})).rejects.toMatchObject({ message: 'no token sent', status: 403 });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('does not run the token request through its own logic (no token for the token route)', async () => {
    const calls = fakeServer([]);
    await fetcher('POST /api/modules/agent-manager/csrf', undefined, {});
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /api/modules/agent-manager/csrf']);
  });

  it('names the module, the route and what was expected when the token answer is not { header, token }', async () => {
    fakeServer([], () => new Response(JSON.stringify({ token: 'only-a-token' }), { status: 200 }));
    await expect(fetcher('POST /api/modules/agent-manager/x', undefined, {})).rejects.toThrow(/agent-manager.*\/csrf.*\{ "header".*"token"/s);
  });

  it('names the module and the status when the token route fails', async () => {
    fakeServer([], () => new Response('nope', { status: 500 }));
    await expect(fetcher('POST /api/modules/agent-manager/x', undefined, {})).rejects.toThrow(/agent-manager.*\/csrf.*500/s);
  });

  it('forgets the token of a module whose csrf route changed or was removed', async () => {
    const calls = fakeServer([]);
    await fetcher('POST /api/modules/agent-manager/x', undefined, {});
    setModuleCsrfRoutes([{ id: 'agent-manager' }]);
    await fetcher('POST /api/modules/agent-manager/y', undefined, {});
    expect(calls.at(-1)!.headers['x-csrf']).toBeUndefined();
  });
});
