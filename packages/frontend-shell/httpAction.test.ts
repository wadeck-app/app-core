import { describe, expect, it } from 'vitest';
import { GET_ACTION, HTTP_ACTION, splitMethod } from './httpAction.mjs';

const names: string[] = [];

describe('splitMethod', () => {
  it('reads the method prefix and keeps the rest', () => {
    expect(splitMethod('POST /api/x/{id}')).toEqual({ method: 'POST', target: '/api/x/{id}' });
  });
  it('has no method without a prefix', () => {
    expect(splitMethod('/api/x')).toEqual({ method: undefined, target: '/api/x' });
  });
});

describe('descriptors', () => {
  it('declares the keys and the access of each type', () => {
    expect(HTTP_ACTION.access).toBe('write');
    expect([...HTTP_ACTION.specKeys].sort()).toEqual(['omitUrlParamsFromBody', 'strictParams', 'url']);
    expect(GET_ACTION.access).toBe('read');
    expect([...GET_ACTION.specKeys].sort()).toEqual(['strictParams', 'url']);
  });
});

describe('validate of $type: http', () => {
  const run = (spec: Record<string, unknown>) => HTTP_ACTION.validate('save', spec, names).map((p) => p.message);

  it('accepts a url with a method', () => {
    expect(run({ url: 'POST /api/x/{id}', strictParams: true, omitUrlParamsFromBody: true })).toEqual([]);
  });
  it('requires url', () => {
    expect(run({}).join()).toContain('"url" is required');
  });
  it('refuses a url that is not a string', () => {
    expect(run({ url: 3 }).join()).toContain('non-empty string');
  });
  it('refuses a write url with no method, naming the fix', () => {
    const problems = HTTP_ACTION.validate('save', { url: '/api/x' }, names);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.severity).toBeUndefined();
    expect(problems[0]!.message).toContain('POST /api/x');
  });
  it('refuses an optional placeholder in the path', () => {
    expect(run({ url: 'POST /api/x/{id?}' }).join()).toContain('optional placeholder');
  });
  it('refuses a non-boolean flag, naming the key', () => {
    expect(run({ url: 'POST /x', strictParams: 'yes' }).join()).toContain('"strictParams" must be true or false');
    expect(run({ url: 'POST /x', omitUrlParamsFromBody: 1 }).join()).toContain('"omitUrlParamsFromBody" must be true or false');
  });
});

describe('validate of $type: get', () => {
  const run = (spec: Record<string, unknown>) => GET_ACTION.validate('load', spec, names).map((p) => p.message);

  it('accepts a url with or without GET', () => {
    expect(run({ url: 'GET /api/x?d={d?}' })).toEqual([]);
    expect(run({ url: '/api/x' })).toEqual([]);
  });
  it('refuses another method, pointing at $type: http', () => {
    const text = run({ url: 'POST /api/x' }).join();
    expect(text).toContain('POST');
    expect(text).toContain('use $type: http for writes');
  });
  it('requires url', () => {
    expect(run({}).join()).toContain('"url" is required');
  });
  it('refuses a non-boolean strictParams', () => {
    expect(run({ url: '/x', strictParams: 'no' }).join()).toContain('"strictParams" must be true or false');
  });
});

describe('typeOf (page-types.ts)', () => {
  // Decision: the data of an http entry has no contract known to the host yet, so it is declared loosely and on purpose, never left to fail.
  it('http: a body of loose fields and an unknown response', () => {
    expect(HTTP_ACTION.typeOf('save', { url: 'POST /api/x' })).toEqual({ body: { typeExpr: 'Record<string, unknown>' }, response: { typeExpr: 'unknown' } });
  });
  it('get: an unknown response and no body', () => {
    expect(GET_ACTION.typeOf('load', { url: '/api/x' })).toEqual({ response: { typeExpr: 'unknown' } });
  });
});
