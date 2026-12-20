import { describe, expect, it } from 'vitest';
import { loadViewCheckContext, viewProblems } from './viewDiagnostics.js';

const doc = (): Record<string, unknown> => ({
  $type: 'VerticalStack',
  $actions: { go: { url: 'GET /api/x/{id}', strictParams: true, onlyTheHostKnowsMe: true } },
  items: [{ $type: 'Text', text: 'hello' }],
});

describe('viewProblems: the $actions keys the shell reads itself', () => {
  const base = loadViewCheckContext();

  it('refuses an $actions key nobody declared, naming it', () => {
    const problems = viewProblems(doc(), { ...base, hostActionKeys: [] });
    expect(problems.map((p) => p.problem).join('\n')).toContain('onlyTheHostKnowsMe');
  });

  it('accepts a key the shell declares as its own (hostActionKeys of its build-info)', () => {
    const problems = viewProblems(doc(), { ...base, hostActionKeys: ['onlyTheHostKnowsMe'] });
    expect(problems.map((p) => p.problem).join('\n')).not.toContain('onlyTheHostKnowsMe');
  });

  it('reads the keys of the bundled shell: strictParams and omitUrlParamsFromBody', () => {
    expect([...(base.hostActionKeys ?? [])].sort()).toEqual(['omitUrlParamsFromBody', 'strictParams']);
  });
});

describe('viewProblems: sources written with $type: http', () => {
  const base = loadViewCheckContext();
  const page = (source: Record<string, unknown>): Record<string, unknown> => ({
    $type: 'Text',
    text: 'hello',
    $sources: { thing: source },
  });
  const text = (source: Record<string, unknown>): string => viewProblems(page(source), base).map((p) => p.problem).join('\n');

  it('accepts a valid typed entry', () => {
    expect(text({ $type: 'http', url: '/api/x/{id}', params: { id: '$route.id' }, poll: '5s' })).toBe('');
  });

  it('reports a key the type does not know', () => {
    expect(text({ $type: 'http', url: '/api/x', pool: '5s' })).toContain('pool');
  });

  it('reports a wrong value of the type', () => {
    expect(text({ $type: 'http', url: '/api/x', poll: 'soon' })).toContain('poll');
  });
});

describe('viewProblems: actions and queries written with $type: http / get', () => {
  const base = loadViewCheckContext();
  const page = (extra: Record<string, unknown>): Record<string, unknown> => ({ $type: 'Text', text: 'hello', ...extra });
  const text = (extra: Record<string, unknown>): string => viewProblems(page(extra), base).map((p) => p.problem).join('\n');

  it('accepts a typed action and a typed query', () => {
    expect(text({ $actions: { save: { $type: 'http', url: 'POST /api/x/{id}', strictParams: true, successMessage: 'ok', reloadSources: true } }, $queries: { load: { $type: 'get', url: '/api/x?d={d?}' } } })).toBe('');
  });

  it('reports a key the type does not know', () => {
    expect(text({ $actions: { save: { $type: 'http', url: 'POST /api/x', omitUrlParam: true } } })).toContain('omitUrlParam');
  });

  it('reports a $queries entry of the write type http', () => {
    const problems = text({ $queries: { load: { $type: 'http', url: 'GET /api/x' } } });
    expect(problems).toContain('query-type-not-read');
    expect(problems).toContain('get');
  });

  it('reports a method other than GET on a get entry, pointing at $type: http', () => {
    expect(text({ $queries: { load: { $type: 'get', url: 'POST /api/x' } } })).toContain('use $type: http for writes');
  });

  it('reports a value of the type, naming the key', () => {
    expect(text({ $actions: { save: { $type: 'http', url: 'POST /api/x', strictParams: 'yes' } } })).toContain('strictParams');
  });
});

describe('viewProblems: $type: navigate and the then key', () => {
  const base = loadViewCheckContext();
  const text = (extra: Record<string, unknown>): string => viewProblems({ $type: 'Text', text: 'hello', ...extra }, base).map((p) => p.problem).join('\n');

  it('accepts a navigate action and an http chained to it', () => {
    expect(text({ $actions: { create: { $type: 'http', url: 'POST /api/x', then: 'open' }, open: { $type: 'navigate', to: '/jobs/{id}', replace: true, strictParams: true } } })).toBe('');
  });

  it('reports an unknown handler in then, naming the handlers of the page', () => {
    const problems = text({ $actions: { create: { $type: 'http', url: 'POST /api/x', then: 'opn' }, open: { $type: 'navigate', to: '/x' } } });
    expect(problems).toContain('"opn"');
    expect(problems).toContain('open');
  });

  it('accepts then on a get query pointing at an action', () => {
    expect(text({ $queries: { load: { $type: 'get', url: '/api/x', then: 'open' } }, $actions: { open: { $type: 'navigate', to: '/x' } } })).toBe('');
  });

  it.each(['https://evil.example', '//evil.example', 'javascript:alert(1)', 'jobs'])('reports a navigate to %s', (to) => {
    expect(text({ $actions: { go: { $type: 'navigate', to } } })).toContain('application path');
  });

  it('reports a missing to and an unknown key', () => {
    expect(text({ $actions: { go: { $type: 'navigate' } } })).toContain('"to" is required');
    expect(text({ $actions: { go: { $type: 'navigate', to: '/x', url: '/y' } } })).toContain('url');
  });

  it('reports navigate in $queries (a write type)', () => {
    expect(text({ $queries: { go: { $type: 'navigate', to: '/x' } } })).toContain('query-type-not-read');
  });
});
