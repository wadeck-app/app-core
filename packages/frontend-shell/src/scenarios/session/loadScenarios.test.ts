import { describe, expect, it } from 'vitest';
import { loadScenarios } from './loadScenarios.js';

const def = (id: string) => ({ id, label: id, create: () => ({ routes: {} }) });

describe('loadScenarios', () => {
  it('imports the entry of the module and returns its scenarios', async () => {
    const seen: string[] = [];
    const list = await loadScenarios('m', '/api/modules/m/_lib/scenarios.mjs?v=1', async (url) => (seen.push(url), { default: [def('a'), def('b')] }));
    expect(list.map((s) => s.id)).toEqual(['a', 'b']);
    expect(seen).toEqual(['/api/modules/m/_lib/scenarios.mjs?v=1']);
  });

  it('says which module and which address when the entry cannot be imported', async () => {
    await expect(
      loadScenarios('m', '/x.mjs', async () => {
        throw new Error('Failed to fetch dynamically imported module');
      }),
    ).rejects.toThrow(/module "m".*\/x\.mjs.*Failed to fetch/s);
  });

  it('says what to export when the default export is not a list of scenarios', async () => {
    await expect(loadScenarios('m', '/x.mjs', async () => ({ default: { id: 'a' } }))).rejects.toThrow(/module "m".*default-export.*defineScenarios/s);
    await expect(loadScenarios('m', '/x.mjs', async () => ({}))).rejects.toThrow(/default-export/);
  });

  it('applies the checks of defineScenarios (a bad id names the module)', async () => {
    await expect(loadScenarios('m', '/x.mjs', async () => ({ default: [def('Bad Id')] }))).rejects.toThrow(/module "m".*"Bad Id"/s);
  });
});
