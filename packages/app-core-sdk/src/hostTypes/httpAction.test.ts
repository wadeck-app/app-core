import { describe, expect, it } from 'vitest';
import { GET_ACTION, HTTP_ACTION, NAVIGATE_ACTION, splitMethod } from './httpAction.js';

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
    expect([...HTTP_ACTION.specKeys].sort()).toEqual(['omitUrlParamsFromBody', 'strictParams', 'then', 'url']);
    expect(GET_ACTION.access).toBe('read');
    expect([...GET_ACTION.specKeys].sort()).toEqual(['response', 'strictParams', 'then', 'url']);
    expect(NAVIGATE_ACTION.access).toBe('write');
    expect([...NAVIGATE_ACTION.specKeys].sort()).toEqual(['replace', 'strictParams', 'to']);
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

describe('then of http and get', () => {
  const handlers = ['save', 'open'];
  it('accepts a known handler', () => {
    expect(HTTP_ACTION.validate('save', { url: 'POST /x', then: 'open' }, handlers)).toEqual([]);
    expect(GET_ACTION.validate('load', { url: '/x', then: 'open' }, handlers)).toEqual([]);
  });
  it('refuses an unknown handler, naming the known ones', () => {
    const message = HTTP_ACTION.validate('save', { url: 'POST /x', then: 'opn' }, handlers).map((p) => p.message).join();
    expect(message).toContain('"opn"');
    expect(message).toContain('open');
  });
  it('refuses a non-string then and a then that names the action itself', () => {
    expect(HTTP_ACTION.validate('save', { url: 'POST /x', then: 3 }, handlers).map((p) => p.message).join()).toContain('"then" must be');
    expect(HTTP_ACTION.validate('save', { url: 'POST /x', then: 'save' }, handlers).map((p) => p.message).join()).toContain('itself');
  });
});

describe('validate of $type: navigate', () => {
  const run = (spec: Record<string, unknown>) => NAVIGATE_ACTION.validate('go', spec, names).map((p) => p.message).join('\n');
  it('accepts a path with placeholders and the flags', () => {
    expect(run({ to: '/jobs/{id}?tab={tab?}', replace: true, strictParams: true })).toBe('');
  });
  it('requires to', () => {
    expect(run({})).toContain('"to" is required');
  });
  it('refuses a non-string or empty to', () => {
    expect(run({ to: 3 })).toContain('non-empty string');
    expect(run({ to: '' })).toContain('non-empty string');
  });
  it.each(['https://evil.example/x', '//evil.example/x', '/\\evil', 'javascript:alert(1)', 'jobs/1', '/redirect?u=https://evil.example'])('refuses %s with the fix', (to) => {
    const message = run({ to });
    expect(message).toContain('application path');
    expect(message).toContain('to: "/');
  });
  it('refuses an optional placeholder in the path and non-boolean flags', () => {
    expect(run({ to: '/jobs/{id?}' })).toContain('optional placeholder');
    expect(run({ to: '/x', replace: 'yes' })).toContain('"replace" must be true or false');
    expect(run({ to: '/x', strictParams: 1 })).toContain('"strictParams" must be true or false');
  });
  it('types a body and no response', () => {
    expect(NAVIGATE_ACTION.typeOf('go', { to: '/x' })).toEqual({ body: { typeExpr: 'Record<string, unknown>' } });
  });
});
