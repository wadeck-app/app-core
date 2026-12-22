import { afterEach, describe, expect, it } from 'vitest';
import { checkModule } from './check.js';
import { makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

// A module that contributes a view to the slot of another module (`prov:shared-slot`); the provider is optional and absent, which is one warning of its own.
function contributor(view: Record<string, unknown>): string {
  const dir = makeModule({
    'manifest.json': JSON.stringify({ id: 'contrib', optionalRequires: { prov: '^1.0.0' }, extensionPoints: [{ kind: 'widget', slot: 'prov:shared-slot', view: { type: 'inline', value: view } }] }, null, 2),
    'src/dsl-views/home.yaml': null,
  });
  dirs.push(dir);
  return dir;
}

describe('check: a contributed view that declares what only a page runs', () => {
  it('warns for each of $sources, $actions and $queries: they are ignored on a contribution, and says what to do', async () => {
    const { warnings } = await checkModule(contributor({ $type: 'Badge', label: 'c', $sources: { a: { $type: 'http', url: '/x' } }, $actions: { b: { $type: 'http', url: '/y' } }, $queries: { c: { $type: 'get', url: '/z' } } }));
    const mine = warnings.filter((w) => w.includes('are ignored'));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toContain('prov:shared-slot');
    expect(mine[0]).toContain('$sources');
    expect(mine[0]).toContain('$actions');
    expect(mine[0]).toContain('$queries');
    expect(mine[0]).toMatch(/the host page|a component|link/);
  });

  it('says nothing about a contribution that declares none of them', async () => {
    const { warnings } = await checkModule(contributor({ $type: 'Badge', label: 'c' }));
    expect(warnings.some((w) => w.includes('are ignored'))).toBe(false);
  });
});
