import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAccessToken, storeAccessToken } from '../auth/session/accessToken.js';
import { fetcher } from './fetcher.js';
import { getErrorMessage } from './errors.js';

const answer = (body: string | null, init: ResponseInit): void => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, init)));
};
const rejection = async (url: string): Promise<Error & { status?: number }> => {
  try {
    await fetcher(url);
  } catch (err) {
    return err as Error & { status?: number };
  }
  throw new Error('the fetcher did not throw');
};

describe('fetcher', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the JSON of a successful answer, and nothing for a 204 or an empty 200', async () => {
    answer('{"id":7}', { status: 201, headers: { 'content-type': 'application/json' } });
    expect(await fetcher('POST /api/modules/task/tasks', undefined, {})).toEqual({ id: 7 });
    answer(null, { status: 204 });
    expect(await fetcher('DELETE /api/modules/task/tasks/7')).toBeUndefined();
    answer('', { status: 200 });
    expect(await fetcher('GET /api/modules/task/ping')).toBeUndefined();
  });

  it('says the status, the route and the likely cause for an empty 500 (a dev proxy whose target is down)', async () => {
    answer('', { status: 500, statusText: 'Internal Server Error', headers: { 'content-type': 'text/plain' } });
    const err = await rejection('POST /api/modules/task/tasks');
    expect(getErrorMessage(err)).toContain('POST /api/modules/task/tasks answered 500 Internal Server Error with no JSON body');
    expect(getErrorMessage(err)).toContain('may be restarting or down');
    expect(err.status).toBe(500);
  });

  it('says the same for a plain-text error body, not a cryptic JSON parse error', async () => {
    answer('Bad Gateway', { status: 500, headers: { 'content-type': 'text/plain' } });
    const err = await rejection('GET /api/modules/task/tasks');
    expect(getErrorMessage(err)).toContain('answered 500');
    expect(getErrorMessage(err)).not.toContain('Unexpected');
  });

  it('keeps the message the module gave in a JSON error', async () => {
    answer('{"error":"task 7 not found"}', { status: 404, headers: { 'content-type': 'application/json' } });
    const err = await rejection('GET /api/modules/task/tasks/7');
    expect(getErrorMessage(err)).toBe('task 7 not found');
    expect(err.status).toBe(404);
    answer('{"message":"bad input"}', { status: 400 });
    expect((await rejection('POST /api/modules/task/tasks')).message).toBe('bad input');
  });

  it('refuses a successful answer that is not JSON (an HTML page for an API route), saying so', async () => {
    answer('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    const err = await rejection('GET /api/modules/nowhere/x');
    expect(getErrorMessage(err)).toContain('answered 200 but not with JSON (content-type "text/html")');
  });
});

describe('fetcher: the access token goes to this origin only', () => {
  beforeEach(() => storeAccessToken('secret-token', 600));
  afterEach(() => {
    clearAccessToken();
    vi.unstubAllGlobals();
  });

  it('sends the Bearer token to a normal /api path of this origin', async () => {
    const spy = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', spy);
    await fetcher('GET /api/modules/task/tasks?x=1');
    const init = (spy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).toMatchObject({ Authorization: 'Bearer secret-token' });
  });

  // The browser reads a backslash as a slash and drops a tab, so these start with "//evil.com": another host.
  it.each([
    ['a backslash', '/\\evil.com/x'],
    ['a tab', '/\t/evil.com/x'],
    ['two slashes', '//evil.com/x'],
  ])('refuses %s that resolves to another host, and sends nothing', async (_name, path) => {
    const spy = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', spy);
    const err = await rejection(`GET ${path}`);
    expect(getErrorMessage(err)).toMatch(/another origin/);
    expect(getErrorMessage(err)).toMatch(/\/api\//);
    expect(spy).not.toHaveBeenCalled();
  });

  it('sends an explicit absolute address without the token', async () => {
    const spy = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', spy);
    await fetcher('GET https://other.example/api/x');
    const init = (spy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).not.toHaveProperty('Authorization');
  });
});

describe('fetcher: requests that change something carry a JSON body', () => {
  afterEach(() => vi.unstubAllGlobals());

  const sentWith = async (url: string, body?: unknown): Promise<RequestInit> => {
    const spy = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', spy);
    await fetcher(url, undefined, body);
    return (spy.mock.calls[0] as unknown as [string, RequestInit])[1];
  };

  // A row or batch action without a form has no body; without a Content-Type the browser sends a "simple" cross-site request, which a module
  // guard (project, agent-manager) refuses with 415.
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s without a body sends {} as application/json', async (method) => {
    const init = await sentWith(`${method} /api/modules/project/deleted/p1/restore`);
    expect(init.body).toBe('{}');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('keeps the body it is given', async () => {
    const init = await sentWith('POST /api/modules/task/tasks', { title: 'x' });
    expect(init.body).toBe('{"title":"x"}');
  });

  it('sends nothing with a GET', async () => {
    const init = await sentWith('GET /api/modules/task/tasks');
    expect(init.body).toBeUndefined();
    expect(init.headers).not.toHaveProperty('Content-Type');
  });
});

describe('fetcher: refusal code', () => {
  it('carries the code of a refusal (flat and nested) next to the status', async () => {
    answer('{"error":"agent-busy","message":"No PIN is set yet."}', { status: 403, headers: { 'content-type': 'application/json' } });
    const flat = (await rejection('PUT /api/modules/x/y')) as Error & { code?: string };
    expect(flat.code).toBe('agent-busy');
    answer('{"ok":false,"error":{"code":"bad-input","message":"Too long"}}', { status: 400, headers: { 'content-type': 'application/json' } });
    expect(((await rejection('PUT /api/modules/x/y')) as Error & { code?: string }).code).toBe('bad-input');
  });
});
