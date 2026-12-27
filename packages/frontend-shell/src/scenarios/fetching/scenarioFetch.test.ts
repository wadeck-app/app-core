import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileRoutes } from '@wadeck-app/app-core-sdk/scenarios';
import { installScenarioFetch } from './scenarioFetch.js';

// A component of a module that calls the browser's plain `fetch` for the routes of its own module, while a scenario is chosen.
describe('installScenarioFetch', () => {
  const rows = [{ id: 'a' }];
  const routes = compileRoutes({
    'GET /api/modules/m/items': () => ({ body: rows }),
    'POST /api/modules/m/items': ({ body }) => ({ status: 201, body: { created: body } }),
    'DELETE /api/modules/m/items/:id': () => ({ status: 204 }),
    'GET /api/modules/m/boom': () => ({ status: 500, body: { message: 'relay unreachable' } }),
  });
  const restores: Array<() => void> = [];
  const real = vi.fn(async () => new Response('"real"', { status: 200 }));

  function install() {
    vi.stubGlobal('fetch', real);
    const restore = installScenarioFetch({ moduleId: 'm', label: 'One', routes });
    restores.push(restore);
    return restore;
  }
  afterEach(() => {
    restores.splice(0).forEach((restore) => restore());
    vi.unstubAllGlobals();
    real.mockClear();
  });

  it('answers a request to a route of the module from the scenario, as a Response with a JSON body', async () => {
    install();
    const res = await fetch('/api/modules/m/items');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'a' }]);
    expect(real).not.toHaveBeenCalled();
  });

  it('gives the handler the parsed JSON body of a write, and the status the handler chose', async () => {
    install();
    const res = await fetch('/api/modules/m/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'x' }) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ created: { name: 'x' } });
  });

  it('answers an error status with its JSON body, and a 204 with no body', async () => {
    install();
    const boom = await fetch('/api/modules/m/boom');
    expect(boom.status).toBe(500);
    expect(await boom.json()).toEqual({ message: 'relay unreachable' });
    const gone = await fetch('/api/modules/m/items/a', { method: 'DELETE' });
    expect(gone.status).toBe(204);
    expect(await gone.text()).toBe('');
  });

  it('reads an absolute address of this origin and a Request object like a path', async () => {
    install();
    expect((await fetch(`${window.location.origin}/api/modules/m/items`)).status).toBe(200);
    expect((await fetch(new Request(`${window.location.origin}/api/modules/m/items`))).status).toBe(200);
    expect(real).not.toHaveBeenCalled();
  });

  it('answers 404 with a message naming the scenario and the request when the module has no such route: never the real backend', async () => {
    install();
    const res = await fetch('/api/modules/m/unknown');
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toContain('Scenario "One" has no route for GET /api/modules/m/unknown');
    expect(real).not.toHaveBeenCalled();
  });

  it('leaves every other request alone: other modules, the shell routes, assets, other origins', async () => {
    install();
    await fetch('/api/modules/other/items');
    await fetch('/api/auth/status');
    await fetch('/assets/index.js');
    await fetch('https://example.com/api/modules/m/items');
    expect(real).toHaveBeenCalledTimes(4);
  });

  it('puts the real fetch back when uninstalled', async () => {
    const restore = install();
    expect(globalThis.fetch).not.toBe(real);
    restore();
    expect(globalThis.fetch).toBe(real);
  });
});
