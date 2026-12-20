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
