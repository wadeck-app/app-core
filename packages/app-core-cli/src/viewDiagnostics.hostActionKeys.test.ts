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
