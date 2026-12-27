import { afterEach, describe, expect, it, vi } from 'vitest';

const real = vi.hoisted(() => ({ elevate: vi.fn(async () => undefined), fetcher: vi.fn(async () => 'real answer') }));
vi.mock('../auth/session/elevation.js', () => ({ elevate: real.elevate }));
vi.mock('../http/fetcher.js', () => ({ fetcher: real.fetcher }));

import { APP_CORE_SHELL_GLOBAL, installShellApi } from './sharedGlobals.js';
import { setActiveScenarioFetcher } from '../scenarios/fetching/activeScenario.js';

// What a component of a module (dsl-lib) gets from `@wadeck-app/app-core-sdk/shell`: `{ elevate, fetcher }` of the shell.
const api = (): { elevate: () => Promise<void>; fetcher: (url: string) => Promise<unknown> } => Reflect.get(globalThis, APP_CORE_SHELL_GLOBAL);

afterEach(() => {
  setActiveScenarioFetcher(undefined);
  vi.clearAllMocks();
});

describe('the shell API of the module components while a scenario is chosen', () => {
  it('goes to the real fetcher and the real PIN dialog when no scenario is chosen', async () => {
    installShellApi();
    expect(await api().fetcher('GET /x')).toBe('real answer');
    await api().elevate();
    expect(real.fetcher).toHaveBeenCalledWith('GET /x', undefined, undefined, undefined);
    expect(real.elevate).toHaveBeenCalledTimes(1);
  });

  it('answers the requests of the components from the scenario, never from the real backend', async () => {
    const scenarioFetcher = vi.fn(async () => 'mock answer');
    setActiveScenarioFetcher(scenarioFetcher);
    installShellApi();
    expect(await api().fetcher('POST /api/modules/m/approve')).toBe('mock answer');
    expect(scenarioFetcher).toHaveBeenCalledWith('POST /api/modules/m/approve', undefined, undefined, undefined);
    expect(real.fetcher).not.toHaveBeenCalled();
  });

  it('opens no PIN dialog: nothing of the scenario reaches the real backend, so there is nothing to unlock', async () => {
    setActiveScenarioFetcher(vi.fn());
    installShellApi();
    await api().elevate();
    expect(real.elevate).not.toHaveBeenCalled();
  });

  it('follows the scenario when it changes after the API was installed (the page keeps one install for the whole session)', async () => {
    installShellApi();
    setActiveScenarioFetcher(async () => 'first mock');
    expect(await api().fetcher('GET /x')).toBe('first mock');
    setActiveScenarioFetcher(undefined);
    expect(await api().fetcher('GET /x')).toBe('real answer');
  });
});
