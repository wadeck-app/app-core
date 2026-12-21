import { describe, expect, it } from 'vitest';
import { HTTP_SOURCE_KEYS, buildHttpUrl, parseDurationMs, validateHttpSource, httpSourceTypeOf } from './httpSource.js';

describe('buildHttpUrl', () => {
  it('fills a path placeholder, encoded', () => {
    expect(buildHttpUrl('/api/x/{id}', { id: 'a b/c' })).toEqual({ ok: true, url: '/api/x/a%20b%2Fc' });
  });

  it('appends the params no placeholder uses as a query string, skipping the empty ones', () => {
    expect(buildHttpUrl('/api/x/{id}', { id: '1', day: '2026-12-20', empty: '', 'a b': 'c&d' })).toEqual({ ok: true, url: '/api/x/1?day=2026-12-20&a%20b=c%26d' });
  });

  it('continues an existing query with &', () => {
    expect(buildHttpUrl('/api/x?full=1', { day: 'd' })).toEqual({ ok: true, url: '/api/x?full=1&day=d' });
  });

  it('keeps the url as is without params', () => {
    expect(buildHttpUrl('/api/x', {})).toEqual({ ok: true, url: '/api/x' });
  });

  it('drops a whole optional query pair when the value is absent or empty, and the ? when none is left', () => {
    expect(buildHttpUrl('/api/x?day={day?}', {})).toEqual({ ok: true, url: '/api/x' });
    expect(buildHttpUrl('/api/x?day={day?}&q=1', { day: '' })).toEqual({ ok: true, url: '/api/x?q=1' });
    expect(buildHttpUrl('/api/x?day={day?}', { day: 'a b' })).toEqual({ ok: true, url: '/api/x?day=a%20b' });
  });

  it('does not append the param an optional placeholder consumed', () => {
    expect(buildHttpUrl('/api/x?day={day?}', { day: '1' })).toEqual({ ok: true, url: '/api/x?day=1' });
  });

  it('reports the required placeholders that resolve to empty or are missing', () => {
    expect(buildHttpUrl('/api/{a}/{b}', { a: '' })).toEqual({ ok: false, missing: ['a', 'b'] });
  });

  it('throws on an optional placeholder in the path, saying what to write', () => {
    expect(() => buildHttpUrl('/api/{id?}/x', { id: '1' })).toThrow(/\{id\?\}.*path.*\{id\}/s);
  });
});

describe('parseDurationMs', () => {
  it('reads seconds and minutes like the legacy form', () => {
    expect(parseDurationMs('5s')).toBe(5000);
    expect(parseDurationMs('2m')).toBe(120000);
    expect(parseDurationMs('5')).toBeUndefined();
    expect(parseDurationMs('1h')).toBeUndefined();
  });
});

describe('validateHttpSource', () => {
  const messages = (spec: Record<string, unknown>): string[] => validateHttpSource('x', spec).map((p) => p.message);

  it('declares the keys of the type', () => {
    expect([...HTTP_SOURCE_KEYS].sort()).toEqual(['cache', 'pollWhen', 'poll', 'response', 'strictParams', 'url'].sort());
  });

  it('accepts a response type name', () => {
    expect(validateHttpSource('x', { url: '/api/x', response: 'TaskList' })).toEqual([]);
  });

  it.each(['not an id', '1Task', '', 3, ['A']])('rejects response %j, naming the source and the fix', (response) => {
    const found = messages({ url: '/a', response });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/\$sources\.x: "response" must be the name of a type exported by src\/commons\/dsl-types\.ts/);
  });

  it('accepts a valid entry', () => {
    expect(validateHttpSource('x', { url: '/api/x/{id}', poll: '5s', cache: '1m', strictParams: true })).toEqual([]);
  });

  it('requires a string url', () => {
    expect(messages({})[0]).toMatch(/url.*required/);
    expect(messages({ url: 3 })[0]).toMatch(/url.*string/);
    expect(messages({ url: '' })[0]).toMatch(/url/);
  });

  it('rejects an unparsable poll or cache, naming the accepted form', () => {
    expect(messages({ url: '/a', poll: '5' })[0]).toMatch(/poll.*"5s".*"1m"/);
    expect(messages({ url: '/a', cache: 'x' })[0]).toMatch(/cache.*"30s".*"5m"/);
    expect(messages({ url: '/a', poll: 5 })[0]).toMatch(/poll.*string/);
  });

  it('rejects a non boolean strictParams', () => {
    expect(messages({ url: '/a', strictParams: 'yes' })[0]).toMatch(/strictParams.*true or false/);
  });

  it('reports pollWhen as an error with the alternatives', () => {
    const problems = validateHttpSource('x', { url: '/a', pollWhen: '$urlParam.live' });
    expect(problems).toHaveLength(1);
    expect(problems[0]!.severity ?? 'error').toBe('error');
    expect(problems[0]!.message).toMatch(/pollWhen.*not supported.*drop pollWhen or keep this source on the legacy form/);
  });

  it('reports an optional placeholder in the path', () => {
    expect(messages({ url: '/a/{id?}/b' })[0]).toMatch(/\{id\?\}.*path/);
  });

  it('accepts an optional placeholder in a query value', () => {
    expect(messages({ url: '/a?day={day?}' })).toEqual([]);
  });

  it('names the source in every message', () => {
    expect(messages({})[0]).toContain('x');
  });
});

describe('httpSourceTypeOf (page-types.ts)', () => {
  // Decision: no contract of the data is known to the host yet, so it is `unknown` on purpose: a component must narrow it.
  it('declares the data as unknown', () => {
    expect(httpSourceTypeOf('items', { url: '/api/items' })).toEqual({ typeExpr: 'unknown' });
  });
});
