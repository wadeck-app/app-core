import { answerFromScenario, noRouteMessage, type ScenarioFetcherOptions } from './scenarioFetcher.js';

export interface ScenarioFetchOptions extends ScenarioFetcherOptions {
  moduleId: string;
}

// The components of a module may call the browser's plain `fetch` (they do not have to go through the shell fetcher). While a scenario is
// chosen, a request to a route of the module's own API ("/api/modules/<moduleId>/...", same origin) is answered by the scenario, as a Response;
// one the scenario has no route for is a 404 that says so, never a call to the real backend. Every other request (the shell's routes, other
// modules, assets, other origins) goes through untouched. Returns the function that puts the previous `fetch` back.
export function installScenarioFetch({ moduleId, ...scenario }: ScenarioFetchOptions): () => void {
  const previous = globalThis.fetch;
  const prefix = `/api/modules/${moduleId}/`;
  const wrapper: typeof fetch = async (input, init) => {
    const request = typeof input === 'string' || input instanceof URL ? undefined : input;
    const url = new URL(request?.url ?? String(input), window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith(prefix)) {
      return previous(input, init);
    }
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    const rawBody = init?.body ?? (request === undefined || method === 'GET' || method === 'HEAD' ? undefined : await request.clone().text());
    let body: unknown;
    if (typeof rawBody === 'string' && rawBody !== '') {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }
    const answer = await answerFromScenario(scenario, method, `${url.pathname}${url.search}`, body);
    if (answer === undefined) {
      return Response.json({ error: noRouteMessage(scenario.label, method, url.pathname) }, { status: 404 });
    }
    if (answer.body === undefined) {
      return new Response(null, { status: answer.status });
    }
    return Response.json(answer.body, { status: answer.status });
  };
  globalThis.fetch = wrapper;
  return () => {
    // Put back only what this call replaced: if another wrapper was installed over it since, it stays.
    if (globalThis.fetch === wrapper) {
      globalThis.fetch = previous;
    }
  };
}
