import type { Fetcher } from '@wadeck-app/dsl-renderer';
import { matchScenarioRoute, type CompiledRoutes } from '@wadeck-app/app-core-sdk/scenarios';

export interface ScenarioFetcherOptions {
  // The label of the scenario, said in the error of a request nothing answers.
  label: string;
  routes: CompiledRoutes;
}

// The fetcher of a page that runs in a scenario: it answers from the mock routes of the scenario, in memory, as the real fetcher would
// answer from the backend (same failures: an error status throws with the message of the body and the status). A request no route answers is
// an error that says what to add, never a call to the real backend: a half-mocked page would look real and is not.
export function createScenarioFetcher({ label, routes }: ScenarioFetcherOptions): Fetcher {
  return async (url: string, _params?: Record<string, string>, body?: unknown): Promise<unknown> => {
    const space = url.indexOf(' ');
    const method = (space >= 0 ? url.slice(0, space) : 'GET').toUpperCase();
    const target = space >= 0 ? url.slice(space + 1) : url;
    const [pathname = '', search = ''] = target.split('?', 2);
    const matched = matchScenarioRoute(routes, method, pathname);
    if (matched === undefined) {
      throw Object.assign(
        new Error(`Scenario "${label}" has no route for ${method} ${pathname}. Add "${method} ${pathname}" to its routes (the request is not sent to the real backend while a scenario is chosen).`),
        { status: 404 },
      );
    }
    const response = await matched.handler({ method, path: pathname, params: matched.params, query: new URLSearchParams(search), body: body === undefined ? undefined : structuredClone(body) });
    if (response.delayMs !== undefined && response.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, response.delayMs));
    }
    const status = response.status ?? 200;
    if (status >= 400) {
      const { message, error } = (typeof response.body === 'object' && response.body !== null ? response.body : {}) as { message?: string; error?: string };
      throw Object.assign(new Error(message ?? error ?? `${method} ${pathname} answered ${status} (scenario "${label}")`), { status });
    }
    if (status === 204 || response.body === undefined) {
      return undefined;
    }
    // A copy, as a network answer is one: the page cannot change the state of the scenario by changing what it received.
    return structuredClone(response.body);
  };
}
