import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOST_ACTION_KEYS, shapeActionRequest } from './actionRequest.js';

const call = (urlTemplate: string, extra: { spec?: Record<string, unknown>; route?: Record<string, string>; search?: string; body?: Record<string, unknown> } = {}) =>
  shapeActionRequest({ url: urlTemplate, ...extra.spec }, { name: 'act', urlTemplate, routeParams: extra.route ?? {}, searchParams: extra.search === undefined ? undefined : new URLSearchParams(extra.search), body: extra.body });

describe('shapeActionRequest: placeholders', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fills {key} from the route, then the query string, then the form data, and keeps the method prefix', () => {
    expect(call('PUT /api/x/{a}/{b}/{c}', { route: { a: '1' }, search: 'a=ignored&b=2', body: { c: 3 } }).url).toBe('PUT /api/x/1/2/3');
  });

  it('sends the whole form data when nothing is asked to be left out', () => {
    expect(call('POST /api/x/{id}', { body: { id: '7', name: 'n' } }).body).toEqual({ id: '7', name: 'n' });
  });

  it('encodes the values only with strictParams (the legacy lenient mode sends them as they are)', () => {
    expect(call('GET /api/x/{id}', { spec: { strictParams: true }, body: { id: 'a b/c' } }).url).toBe('GET /api/x/a%20b%2Fc');
    expect(call('GET /api/x/{id}', { body: { id: 'a b' } }).url).toBe('GET /api/x/a b');
  });

  it('strictParams: a placeholder without a value fails before the request, naming it and what is available', () => {
    expect(() => call('GET /api/x/{id}', { spec: { strictParams: true }, route: { other: '1' } })).toThrow(/\{id\}.*\(available: other\).*Pass it in the form data, the route or the query string/);
  });

  it('lenient mode: a placeholder without a value becomes empty, with one warning per action and key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(call('GET /api/x/{id}').url).toBe('GET /api/x/');
    call('GET /api/x/{id}');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('strictParams: true');
  });
});

describe('shapeActionRequest: optional query values {key?}', () => {
  it('drops the whole key=value pair when the value is absent or empty, and the "?" when no pair is left', () => {
    expect(call('GET /api/d?day={day?}&cat={cat?}&s={s?}', { body: { cat: 'x' } }).url).toBe('GET /api/d?cat=x');
    expect(call('GET /api/d?day={day?}&cat={cat?}', { body: { day: '', cat: '' } }).url).toBe('GET /api/d');
    expect(call('GET /api/d?limit=10&day={day?}').url).toBe('GET /api/d?limit=10');
  });

  it('encodes a present optional value (it is new grammar: no legacy to keep)', () => {
    expect(call('GET /api/d?q={q?}', { body: { q: 'a b&c' } }).url).toBe('GET /api/d?q=a%20b%26c');
  });

  it('is an error in the path: a path segment cannot be left out', () => {
    expect(() => call('GET /api/d/{id?}/x', { body: {} })).toThrow(/\{id\?\}.*query/);
  });

  it('leaves an optional value that is also used by the query of the page alone: it reads the same sources as {key}', () => {
    expect(call('GET /api/d?day={day?}', { search: 'day=2026-12-20' }).url).toBe('GET /api/d?day=2026-12-20');
  });
});

describe('shapeActionRequest: omitUrlParamsFromBody', () => {
  it('leaves out the fields the URL took from the form data, not the ones a route or query value supplied', () => {
    const out = call('PUT /api/x/{id}/{name}', { spec: { omitUrlParamsFromBody: true }, route: { name: 'fromRoute' }, body: { id: '1', name: 'form', keep: true } });
    expect(out.url).toBe('PUT /api/x/1/fromRoute');
    expect(out.body).toEqual({ name: 'form', keep: true });
  });

  it('sends no body when nothing is left', () => {
    expect(call('DELETE /api/x/{id}', { spec: { omitUrlParamsFromBody: true }, body: { id: '1' } }).body).toBeUndefined();
  });

  it('also leaves out an optional query value taken from the form', () => {
    const out = call('GET /api/d?day={day?}', { spec: { omitUrlParamsFromBody: true }, body: { day: '2026-12-20', other: 1 } });
    expect(out.url).toBe('GET /api/d?day=2026-12-20');
    expect(out.body).toEqual({ other: 1 });
  });
});

describe('HOST_ACTION_KEYS', () => {
  it('lists the keys of the request that this host reads', () => {
    expect([...HOST_ACTION_KEYS].sort()).toEqual(['omitUrlParamsFromBody', 'strictParams']);
  });
});
