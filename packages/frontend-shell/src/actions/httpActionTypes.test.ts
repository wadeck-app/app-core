import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionCall, Fetcher } from '@wadeck-app/dsl-renderer';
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
