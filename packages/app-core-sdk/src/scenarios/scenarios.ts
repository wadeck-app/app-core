// For the module that wants its pages shown in a chosen state with mock data: a scenario is a mock backend that runs in the browser, in memory,
// answering the requests of the page instead of the real backend, so that what the user does on the page (approve, sign, delete) changes the data
// the next request returns. Browser code, imports nothing. The shell loads `src/dsl-scenarios/index.ts` of a module only in development or when
// app-core is started with `--scenarios`; it is embedded in the package but never fetched otherwise.
//
//   export default defineScenarios([
//     {
//       id: 'one-pending',
//       label: 'One candidacy pending',
//       pages: ['/candidacies'],
//       create: () => {
//         const rows = [{ id: 'c1', status: 'pending' }];
//         return {
//           routes: {
//             'GET /api/modules/machine/candidacies': () => ({ body: rows }),
//             'POST /api/modules/machine/candidacies/:id/approve': ({ params }) => {
//               rows.find((row) => row.id === params['id'])!.status = 'approved';
//               return { body: { ok: true }, delayMs: 300 };
//             },
//           },
//         };
//       },
//     },
//   ]);

export interface ScenarioRequest {
  // Upper case.
  readonly method: string;
  // The path without the query string, as sent ("/api/modules/machine/candidacies/c1").
  readonly path: string;
  // The ":param" segments of the route that matched, decoded.
  readonly params: Readonly<Record<string, string>>;
  readonly query: URLSearchParams;
  // The JSON body when there is one, else undefined.
  readonly body: unknown;
}

export interface ScenarioResponse {
  // Default 200. An error status (>= 400) is what the page gets, as with a real backend.
  readonly status?: number;
  readonly body?: unknown;
  // Waits before answering, to see the loading states.
  readonly delayMs?: number;
}

export type ScenarioHandler = (request: ScenarioRequest) => ScenarioResponse | Promise<ScenarioResponse>;

export interface ScenarioInstance {
  // "METHOD /path/:param" -> handler. The path is the full path of the request ("/api/modules/<moduleId>/...").
  readonly routes: Readonly<Record<string, ScenarioHandler>>;
  // Seeds the page when it mounts: `$vars` keys and the results of actions (`resultKey`), for the states of the page that no request gives.
  readonly state?: Readonly<Record<string, unknown>>;
}

export interface ScenarioDefinition {
  // Lower case letters, digits and "-". Stored in the browser to remember the choice.
  readonly id: string;
  // The text of the choice in the dock.
  readonly label: string;
  // What it changes, shown as the tooltip of the choice.
  readonly hint?: string;
  // The pages of the module it applies to, by address ("/candidacies"). Absent: every page of the module.
  readonly pages?: readonly string[];
  // Called each time the scenario is picked or reset: it returns fresh data, so the starting state comes back.
  readonly create: () => ScenarioInstance;
}

// The dock choice that means "no scenario, the real backend".
export const REAL_SCENARIO_ID = 'real';

const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

// Checks what a module wrote, at the place it wrote it: a wrong scenario fails when the module loads, not when somebody picks it.
export function defineScenarios(scenarios: readonly ScenarioDefinition[]): readonly ScenarioDefinition[] {
  const seen = new Set<string>();
  for (const scenario of scenarios) {
    if (scenario.id === REAL_SCENARIO_ID) {
      throw new Error(`Scenario id "${REAL_SCENARIO_ID}" is reserved: it is the dock choice that means "no scenario". Pick another id.`);
    }
    if (!ID_PATTERN.test(scenario.id)) {
      throw new Error(`Scenario id "${scenario.id}" is not valid: use lower case letters, digits and "-", starting with a letter (for example "one-pending").`);
    }
    if (seen.has(scenario.id)) {
      throw new Error(`Scenario id "${scenario.id}" is used twice: ids must be different, they are what the browser remembers.`);
    }
    seen.add(scenario.id);
    if (scenario.label.trim() === '') {
      throw new Error(`Scenario "${scenario.id}" has an empty label: it is the text of its choice in the dock.`);
    }
    for (const page of scenario.pages ?? []) {
      if (!page.startsWith('/')) {
        throw new Error(`Scenario "${scenario.id}": the page "${page}" must start with "/" (the address of a page of the module, for example "/candidacies").`);
      }
    }
  }
  return scenarios;
}

interface CompiledRoute {
  readonly method: string;
  readonly segments: readonly string[];
  readonly handler: ScenarioHandler;
  // Number of fixed segments: a fixed segment wins over a ":param" at the same place.
  readonly fixed: number;
}

export type CompiledRoutes = readonly CompiledRoute[];

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

export function compileRoutes(routes: Readonly<Record<string, ScenarioHandler>>): CompiledRoutes {
  const compiled = Object.entries(routes).map(([key, handler]): CompiledRoute => {
    const space = key.indexOf(' ');
    const method = space < 0 ? '' : key.slice(0, space);
    const path = space < 0 ? '' : key.slice(space + 1);
    if (!METHODS.has(method) || !path.startsWith('/')) {
      throw new Error(`Scenario route "${key}" is not valid: write "METHOD /path" with a method among ${[...METHODS].join(', ')} (for example "GET /api/modules/machine/candidacies/:id").`);
    }
    const segments = path.split('/').slice(1);
    return { method, segments, handler, fixed: segments.filter((s) => !s.startsWith(':')).length };
  });
  return compiled.sort((a, b) => b.fixed - a.fixed);
}

// The route that answers a request, with its decoded ":param" values; undefined when none does.
export function matchScenarioRoute(routes: CompiledRoutes, method: string, pathname: string): { handler: ScenarioHandler; params: Record<string, string> } | undefined {
  const wanted = pathname.split('/').slice(1);
  for (const route of routes) {
    if (route.method !== method.toUpperCase() || route.segments.length !== wanted.length) {
      continue;
    }
    const params: Record<string, string> = {};
    const matches = route.segments.every((segment, index) => {
      const actual = wanted[index] ?? '';
      if (segment.startsWith(':')) {
        params[segment.slice(1)] = decodeURIComponent(actual);
        return true;
      }
      return segment === actual;
    });
    if (matches) {
      return { handler: route.handler, params };
    }
  }
  return undefined;
}
