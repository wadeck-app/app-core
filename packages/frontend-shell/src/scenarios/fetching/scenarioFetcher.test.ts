import { describe, expect, it, vi } from 'vitest';
import { compileRoutes } from '@wadeck-app/app-core-sdk/scenarios';
import { createScenarioFetcher } from './scenarioFetcher.js';

// The fetcher of a page in a scenario: answers from the mock routes of the scenario, in memory, and never from the real backend.
describe('createScenarioFetcher', () => {
  const rows = [{ id: 'c1', status: 'pending' }];
  const routes = compileRoutes({
    'GET /api/modules/m/candidacies': () => ({ body: rows }),
    'GET /api/modules/m/candidacies/:id': ({ params }) => {
      const row = rows.find((r) => r.id === params['id']);
      return row === undefined ? { status: 404, body: { error: 'no such candidacy' } } : { body: row };
    },
    'POST /api/modules/m/candidacies/:id/approve': ({ params, body }) => {
      const row = rows.find((r) => r.id === params['id']);
      if (row !== undefined) {
        row.status = (body as { as?: string }).as ?? 'approved';
      }
      return { body: { ok: true } };
    },
    'DELETE /api/modules/m/candidacies/:id': () => ({ status: 204 }),
    'GET /api/modules/m/slow': () => ({ body: 'late', delayMs: 50 }),
    'GET /api/modules/m/boom': () => ({ status: 500, body: { message: 'relay unreachable' } }),
  });
  const make = () => createScenarioFetcher({ label: 'One pending', routes });

  it('answers a GET with the body of the route', async () => {
    expect(await make()('GET /api/modules/m/candidacies')).toEqual([{ id: 'c1', status: 'pending' }]);
  });

  it('reads the ":param" of the path and ignores the query string for the match, giving it to the handler', async () => {
    const seen = vi.fn();
    const f = createScenarioFetcher({ label: 's', routes: compileRoutes({ 'GET /x/:id': (request) => (seen(request.params, request.query.get('page')), { body: 1 }) }) });
    await f('GET /x/a%20b?page=2');
    expect(seen).toHaveBeenCalledWith({ id: 'a b' }, '2');
  });

  it('lets an action change what the next read returns (the page stays alive)', async () => {
    const f = make();
    await f('POST /api/modules/m/candidacies/c1/approve', undefined, { as: 'signed' });
    expect(await f('GET /api/modules/m/candidacies/c1')).toEqual({ id: 'c1', status: 'signed' });
  });

  it('hands the page a copy: changing what it got does not change the state of the scenario', async () => {
    const f = make();
    const got = (await f('GET /api/modules/m/candidacies')) as Array<{ status: string }>;
    got[0]!.status = 'hacked';
    expect(await f('GET /api/modules/m/candidacies/c1')).toMatchObject({ status: 'signed' });
  });

  it('answers undefined for a 204, like the real fetcher', async () => {
    expect(await make()('DELETE /api/modules/m/candidacies/c1')).toBeUndefined();
  });

  it('throws like the real fetcher for an error status: the message of the body and the status', async () => {
    await expect(make()('GET /api/modules/m/boom')).rejects.toMatchObject({ message: 'relay unreachable', status: 500 });
    await expect(make()('GET /api/modules/m/candidacies/zzz')).rejects.toMatchObject({ message: 'no such candidacy', status: 404 });
  });

  it('waits delayMs before answering', async () => {
    const started = Date.now();
    await make()('GET /api/modules/m/slow');
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
  });

  it('fails loudly, naming the scenario and the request, when no route matches: it is never sent to the real backend', async () => {
    const real = vi.fn();
    vi.stubGlobal('fetch', real);
    await expect(make()('GET /api/modules/m/unknown')).rejects.toMatchObject({ status: 404, message: expect.stringContaining('Scenario "One pending" has no route for GET /api/modules/m/unknown') });
    expect(real).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('says what to add, in the message of an unmatched request', async () => {
    await expect(make()('GET /api/modules/m/unknown')).rejects.toThrow(/Add "GET \/api\/modules\/m\/unknown"/);
  });
});
