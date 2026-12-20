import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionCall } from '@wadeck-app/dsl-renderer';
import type { Fetcher } from './fetcher.js';
import { createActionTypes } from './httpActionTypes.js';

const run = vi.fn();

function setup(answer: unknown = { ok: 1 }) {
  const fetcher = vi.fn<Fetcher>().mockResolvedValue(answer);
  const types = createActionTypes(fetcher);
  return { fetcher, http: types['http']!, get: types['get']! };
}

const call = (extra: Partial<ActionCall>): ActionCall => ({ kind: 'named', name: 'save', routeParams: {}, searchParams: undefined, body: undefined, ...extra });

afterEach(() => vi.restoreAllMocks());

describe('createActionTypes', () => {
  it('registers http as a write and get as a read', () => {
    const { http, get } = setup();
    expect([http.access, get.access]).toEqual(['write', 'read']);
  });
});

describe('http: named', () => {
  it('fills the url from the route, then the query string, then the form data, and sends the body', async () => {
    const { fetcher, http } = setup();
    const result = await http.execute(
      { url: 'POST /api/x/{id}?d={d}&e={e}' },
      call({ routeParams: { id: '7' }, searchParams: new URLSearchParams('id=other&d=q'), body: { id: 'b', d: 'b', e: 'form', name: 'n' } }),
      run,
    );
    expect(result).toEqual({ ok: 1 });
    expect(fetcher).toHaveBeenCalledWith('POST /api/x/7?d=q&e=form', undefined, { id: 'b', d: 'b', e: 'form', name: 'n' }, undefined);
  });

  it('does not append unused params to the url', async () => {
    const { fetcher, http } = setup();
    await http.execute({ url: 'POST /api/x' }, call({ routeParams: { id: '7' }, body: { a: 1 } }), run);
    expect(fetcher).toHaveBeenCalledWith('POST /api/x', undefined, { a: 1 }, undefined);
  });

  it('omits from the body the fields the url took from it (and only those)', async () => {
    const { fetcher, http } = setup();
    await http.execute(
      { url: 'POST /api/x/{id}/{slug}', omitUrlParamsFromBody: true },
      call({ routeParams: { slug: 's' }, body: { id: '1', slug: 'form', name: 'n' } }),
      run,
    );
    expect(fetcher).toHaveBeenCalledWith('POST /api/x/1/s', undefined, { slug: 'form', name: 'n' }, undefined);
  });

  it('sends no body when omitting leaves nothing', async () => {
    const { fetcher, http } = setup();
    await http.execute({ url: 'POST /api/x/{id}', omitUrlParamsFromBody: true }, call({ body: { id: '1' } }), run);
    expect(fetcher).toHaveBeenCalledWith('POST /api/x/1', undefined, undefined, undefined);
  });

  it('strict: a missing placeholder rejects naming the key, the action and the url, without a request', async () => {
    const { fetcher, http } = setup();
    await expect(http.execute({ url: 'POST /api/x/{id}', strictParams: true }, call({}), run)).rejects.toThrow(/\{id\}.*POST \/api\/x\/\{id\}/s);
    await expect(http.execute({ url: 'POST /api/x/{id}', strictParams: true }, call({}), run)).rejects.toThrow(/save/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('lenient: sends an empty value and warns once per action and key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetcher, http } = setup();
    await http.execute({ url: 'POST /api/x/{id}/y' }, call({ name: 'lenientOnce' }), run);
    await http.execute({ url: 'POST /api/x/{id}/y' }, call({ name: 'lenientOnce' }), run);
    expect(fetcher).toHaveBeenCalledWith('POST /api/x//y', undefined, undefined, undefined);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('{id}');
  });

  it('drops an optional query pair when the value is absent', async () => {
    const { fetcher, http } = setup();
    await http.execute({ url: 'POST /api/x?day={day?}&q=1', strictParams: true }, call({}), run);
    expect(fetcher).toHaveBeenCalledWith('POST /api/x?q=1', undefined, undefined, undefined);
  });

  it('rejects an optional placeholder in the path', async () => {
    const { http } = setup();
    await expect(http.execute({ url: 'POST /api/x/{id?}' }, call({}), run)).rejects.toThrow(/optional placeholder/);
  });

  it('passes the fetcher error through untouched (status, code)', async () => {
    const failure = Object.assign(new Error('busy'), { status: 409, code: 'agent-busy' });
    const { fetcher, http } = setup();
    fetcher.mockRejectedValue(failure);
    await expect(http.execute({ url: 'POST /api/x' }, call({}), run)).rejects.toBe(failure);
  });

  it('turns a fetcher that throws synchronously into a rejection', async () => {
    const failure = new Error('sync');
    const fetcher = vi.fn<Fetcher>(() => {
      throw failure;
    });
    await expect(createActionTypes(fetcher)['http']!.execute({ url: 'POST /api/x' }, call({}), run)).rejects.toBe(failure);
  });
});

describe('http: row', () => {
  it('fills the url from the row first, then route and query, passes { id } and the click body', async () => {
    const { fetcher, http } = setup();
    await http.execute(
      { url: 'DELETE /api/x/{id}?p={p}' },
      call({ kind: 'row', row: { id: 5, name: 'a' }, routeParams: { id: 'route', p: 'r' }, body: { reason: 'x' } }),
      run,
    );
    expect(fetcher).toHaveBeenCalledWith('DELETE /api/x/5?p=r', { id: '5' }, { reason: 'x' }, undefined);
  });

  it('strict: names the missing key and the row keys', async () => {
    const { http } = setup();
    await expect(http.execute({ url: 'POST /api/x/{slug}', strictParams: true }, call({ kind: 'row', row: { id: 1 } }), run)).rejects.toThrow(/\{slug\}.*id/s);
  });
});

describe('http: batch', () => {
  it('sends the ids of the selected rows, and the option when there is one', async () => {
    const { fetcher, http } = setup();
    await http.execute({ url: 'POST /api/x/{scope}/purge' }, call({ kind: 'batch', rows: [{ id: 1 }, { id: 'b' }], routeParams: { scope: 's' }, option: '7d' }), run);
    expect(fetcher).toHaveBeenCalledWith('POST /api/x/s/purge', undefined, { ids: [1, 'b'], option: '7d' }, undefined);
  });

  it('sends only ids without an option', async () => {
    const { fetcher, http } = setup();
    await http.execute({ url: 'POST /api/x/purge' }, call({ kind: 'batch', rows: [{ id: 1 }] }), run);
    expect(fetcher).toHaveBeenCalledWith('POST /api/x/purge', undefined, { ids: [1] }, undefined);
  });
});

describe('get', () => {
  it('requests GET filled from the route, then the query string, then the payload; no body', async () => {
    const { fetcher, get } = setup([1]);
    const result = await get.execute({ url: '/api/x/{id}?d={d?}&q={q}' }, call({ name: 'load', routeParams: { id: '1' }, searchParams: new URLSearchParams('q=s'), body: { d: 'p' } }), run);
    expect(result).toEqual([1]);
    expect(fetcher).toHaveBeenCalledWith('GET /api/x/1?d=p&q=s', undefined, undefined, undefined);
  });

  it('fails before the request on a missing placeholder by default (read defaults)', async () => {
    const { fetcher, get } = setup();
    await expect(get.execute({ url: '/api/x/{id}' }, call({ name: 'load' }), run)).rejects.toThrow(/\{id\}.*load/s);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('strictParams: false makes it lenient', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetcher, get } = setup();
    await get.execute({ url: '/api/x/{id}/y', strictParams: false }, call({ name: 'loadLenient' }), run);
    expect(fetcher).toHaveBeenCalledWith('GET /api/x//y', undefined, undefined, undefined);
  });

  it('fills a row action from the row', async () => {
    const { fetcher, get } = setup();
    await get.execute({ url: '/api/x/{id}' }, call({ kind: 'row', row: { id: 3 } }), run);
    expect(fetcher).toHaveBeenCalledWith('GET /api/x/3', { id: '3' }, undefined, undefined);
  });

  it('refuses a batch call, pointing at $type: http', async () => {
    const { get } = setup();
    await expect(get.execute({ url: '/api/x' }, call({ kind: 'batch', rows: [] }), run)).rejects.toThrow(/batch.*\$type: http/s);
  });

  it('passes the fetcher error through untouched', async () => {
    const failure = Object.assign(new Error('x'), { status: 500 });
    const { fetcher, get } = setup();
    fetcher.mockRejectedValue(failure);
    await expect(get.execute({ url: '/api/x' }, call({}), run)).rejects.toBe(failure);
  });
});

describe('then', () => {
  it('http: runs the handler with the response object as its payload, after the request, and keeps the response', async () => {
    const order: string[] = [];
    const fetcher = vi.fn<Fetcher>(async () => {
      order.push('fetch');
      return { id: 'j1', n: 2 };
    });
    const fakeRun = vi.fn(async () => {
      order.push('run');
    });
    const result = await createActionTypes(fetcher)['http']!.execute({ url: 'POST /api/x', then: 'open' }, call({}), fakeRun);
    expect(fakeRun).toHaveBeenCalledWith('open', { id: 'j1', n: 2 });
    expect(order).toEqual(['fetch', 'run']);
    expect(result).toEqual({ id: 'j1', n: 2 });
  });

  it.each([[[1, 2]], ['text'], [null], [undefined], [7]])('passes {} when the response is not a plain object (%j)', async (answer) => {
    const http = createActionTypes(vi.fn<Fetcher>().mockResolvedValue(answer))['http']!;
    const fakeRun = vi.fn(async () => undefined);
    await http.execute({ url: 'POST /api/x', then: 'open' }, call({}), fakeRun);
    expect(fakeRun).toHaveBeenCalledWith('open', {});
  });

  it('get: also chains', async () => {
    const { get } = setup({ id: 3 });
    const fakeRun = vi.fn(async () => undefined);
    await get.execute({ url: '/api/x', then: 'open' }, call({ name: 'load' }), fakeRun);
    expect(fakeRun).toHaveBeenCalledWith('open', { id: 3 });
  });

  it('does not run the handler when the request fails', async () => {
    const { fetcher, http } = setup();
    fetcher.mockRejectedValue(new Error('boom'));
    const fakeRun = vi.fn(async () => undefined);
    await expect(http.execute({ url: 'POST /api/x', then: 'open' }, call({}), fakeRun)).rejects.toThrow('boom');
    expect(fakeRun).not.toHaveBeenCalled();
  });

  it('rejects the action when the handler fails', async () => {
    const { http } = setup();
    const failure = new Error('handler failed');
    await expect(http.execute({ url: 'POST /api/x', then: 'open' }, call({}), vi.fn().mockRejectedValue(failure))).rejects.toBe(failure);
  });

  it('does not call run without then', async () => {
    const { http } = setup();
    const fakeRun = vi.fn();
    await http.execute({ url: 'POST /api/x' }, call({}), fakeRun);
    expect(fakeRun).not.toHaveBeenCalled();
  });
});

describe('navigate', () => {
  function withNavigate() {
    const navigate = vi.fn();
    const types = createActionTypes(vi.fn<Fetcher>(), { navigate });
    return { navigate, nav: types['navigate']! };
  }

  it('is a write type', () => {
    expect(withNavigate().nav.access).toBe('write');
  });

  it('navigates to the filled path, replace defaults to false, and resolves with undefined', async () => {
    const { navigate, nav } = withNavigate();
    await expect(nav.execute({ to: '/jobs/{id}' }, call({ body: { id: 'j1' } }), run)).resolves.toBeUndefined();
    expect(navigate).toHaveBeenCalledWith('/jobs/j1', { replace: false });
  });

  it('passes replace', async () => {
    const { navigate, nav } = withNavigate();
    await nav.execute({ to: '/x', replace: true }, call({}), run);
    expect(navigate).toHaveBeenCalledWith('/x', { replace: true });
  });

  it('fills from the row, then route, query string and body', async () => {
    const { navigate, nav } = withNavigate();
    await nav.execute({ to: '/a/{id}/{r}?q={q}&b={b}' }, call({ kind: 'row', row: { id: 5 }, routeParams: { id: 'route', r: 'rr' }, searchParams: new URLSearchParams('q=s'), body: { b: 'body' } }), run);
    expect(navigate).toHaveBeenCalledWith('/a/5/rr?q=s&b=body', { replace: false });
  });

  it('drops an optional query pair when absent', async () => {
    const { navigate, nav } = withNavigate();
    await nav.execute({ to: '/a?day={day?}&q=1' }, call({}), run);
    expect(navigate).toHaveBeenCalledWith('/a?q=1', { replace: false });
  });

  it('strict: rejects naming the key and the action, without navigating', async () => {
    const { navigate, nav } = withNavigate();
    await expect(nav.execute({ to: '/jobs/{id}', strictParams: true }, call({ name: 'go' }), run)).rejects.toThrow(/\{id\}.*go|go.*\{id\}/s);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('lenient: warns once per action and key and substitutes an empty string', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { navigate, nav } = withNavigate();
    await nav.execute({ to: '/jobs/{id}/x' }, call({ name: 'navOnce' }), run);
    await nav.execute({ to: '/jobs/{id}/x' }, call({ name: 'navOnce' }), run);
    expect(navigate).toHaveBeenCalledWith('/jobs//x', { replace: false });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('refuses an external or scheme target at runtime too, without navigating', async () => {
    const { navigate, nav } = withNavigate();
    await expect(nav.execute({ to: 'https://evil.example' }, call({}), run)).rejects.toThrow(/application path/);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('rejects with an actionable error when the shell gave no navigate function', async () => {
    const nav = createActionTypes(vi.fn<Fetcher>())['navigate']!;
    await expect(nav.execute({ to: '/x' }, call({ name: 'go' }), run)).rejects.toThrow(/navigate/);
  });

  it('chains: an http then a navigate through run, with the response as the body', async () => {
    const navigate = vi.fn();
    const types = createActionTypes(vi.fn<Fetcher>().mockResolvedValue({ id: 'new1' }), { navigate });
    const fakeRun = vi.fn((name: string, payload?: Record<string, unknown>) => types['navigate']!.execute({ to: '/jobs/{id}' }, call({ name, body: payload }), run));
    await types['http']!.execute({ url: 'POST /api/jobs', then: 'open' }, call({}), fakeRun);
    expect(navigate).toHaveBeenCalledWith('/jobs/new1', { replace: false });
  });
});
