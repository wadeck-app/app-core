import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from './check.js';
import { makeModule, removeModule } from './test-helpers/makeModule.js';

const SHELL = ['AbExperimentsContext', 'HeaderActionsContext', 'RouterContext', 'ToastContext', 'UrlParamContext'];
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

async function warningsOf(view: string, componentTypes: Record<string, string> = {}): Promise<string[]> {
  const dir = makeModule({ 'src/dsl-views/home.yaml': view });
  dirs.push(dir);
  return (await checkModule(dir, { viewCheck: { providedContexts: SHELL, componentTypes } })).warnings;
}

describe('check: the typed binding check', () => {
  it('says nothing for a view that binds no source', async () => {
    expect((await warningsOf('$type: Badge\nlabel: hi\n')).filter((w) => w.includes('binding'))).toEqual([]);
  });

  it('warns (never fails) a bound prop whose component has no typed props, naming the grace end', async () => {
    const view = '$sources:\n  items:\n    $type: http\n    url: GET /api/modules/test-module/items\n$type: Badge\nlabel: $sources.items\n';
    const found = (await warningsOf(view)).filter((w) => w.includes('typed binding'));
    expect(found.length).toBeGreaterThan(0);
    expect(found.join('\n')).toContain('2027-01-19');
  });
});
