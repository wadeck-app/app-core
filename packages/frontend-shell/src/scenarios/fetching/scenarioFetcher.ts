import type { Fetcher } from '@wadeck-app/app-core-sdk/host-types';
import { matchScenarioRoute, type CompiledRoutes } from '@wadeck-app/app-core-sdk/scenarios';

export interface ScenarioFetcherOptions {
  // The label of the scenario, said in the error of a request nothing answers.
  label: string;
  routes: CompiledRoutes;
}

export interface ScenarioAnswer {
  status: number;
  // A copy, as a network answer is one: the page cannot change the state of the scenario by changing what it received. Undefined: no body.
  body: unknown;
}

// The message of a request no route of the scenario answers: what happened and what to add.
export function noRouteMessage(label: string, method: string, pathname: string): string {
  return `Scenario "${label}" has no route for ${method} ${pathname}. Add "${method} ${pathname}" to its routes (the request is not sent to the real backend while a scenario is chosen).`;
}

// What the routes of the scenario answer to "METHOD /path?query", or undefined when no route matches. Shared by the fetcher of the views and
// the interception of the plain `fetch` of the components (scenarioFetch.ts).
export async function answerFromScenario({ routes }: ScenarioFetcherOptions, method: string, target: string, body: unknown): Promise<ScenarioAnswer | undefined> {
  const [pathname = '', search = ''] = target.split('?', 2);
  const matched = matchScenarioRoute(routes, method, pathname);
  if (matched === undefined) {
    return undefined;
  }
  const response = await matched.handler({ method, path: pathname, params: matched.params, query: new URLSearchParams(search), body: body === undefined ? undefined : structuredClone(body) });
  if (response.delayMs !== undefined && response.delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, response.delayMs));
  }
  const status = response.status ?? 200;
  return { status, body: status === 204 || response.body === undefined ? undefined : structuredClone(response.body) };
}

// The fetcher of a page that runs in a scenario: it answers from the mock routes of the scenario, in memory, as the real fetcher would
// answer from the backend (same failures: an error status throws with the message of the body and the status). A request no route answers is
// an error that says what to add, never a call to the real backend: a half-mocked page would look real and is not.
export function createScenarioFetcher(options: ScenarioFetcherOptions): Fetcher {
  return async (url: string, _params?: Record<string, string>, body?: unknown): Promise<unknown> => {
    const space = url.indexOf(' ');
    const method = (space >= 0 ? url.slice(0, space) : 'GET').toUpperCase();
    const target = space >= 0 ? url.slice(space + 1) : url;
    const answer = await answerFromScenario(options, method, target, body);
    if (answer === undefined) {
      const pathname = target.split('?', 1)[0] ?? target;
      throw Object.assign(new Error(noRouteMessage(options.label, method, pathname)), { status: 404 });
    }
    if (answer.status >= 400) {
      const { message, error } = (typeof answer.body === 'object' && answer.body !== null ? answer.body : {}) as { message?: string; error?: string };
      throw Object.assign(new Error(message ?? error ?? `${method} ${target.split('?', 1)[0]} answered ${answer.status} (scenario "${options.label}")`), { status: answer.status });
    }
    return answer.body;
  };
}
