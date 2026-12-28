// The CSRF token of the modules that guard their writes with one. A module declares `csrf: { route }` in its manifest; the shell fetches
// { header, token } from /api/modules/<id><route> once, and the fetcher (fetcher.ts) sends it on every non-GET call to that module. The page
// runner's `$actions` and the components of a dsl-lib both go through that fetcher, so no module reimplements this.

interface CsrfToken {
  header: string;
  token: string;
}

// module id -> the route of its token (from the module list of the shell).
let routes = new Map<string, string>();
// module id -> the token in use, or the request that is fetching it (one request however many writes start together).
const tokens = new Map<string, Promise<CsrfToken>>();

// Called with each answer of GET /api/modules. A module that lost its csrf route or changed it is forgotten with its token.
export function setModuleCsrfRoutes(modules: ReadonlyArray<{ id: string; csrf?: { route: string } }>): void {
  const next = new Map<string, string>();
  for (const m of modules) {
    if (m.csrf !== undefined) {
      next.set(m.id, m.csrf.route);
    }
  }
  for (const [id, route] of routes) {
    if (next.get(id) !== route) {
      tokens.delete(id);
    }
  }
  routes = next;
}

// The module a path of this app belongs to: /api/modules/<id>/...
export function moduleOfPath(path: string): string | undefined {
  return /^\/api\/modules\/([^/?#]+)(?:[/?#]|$)/.exec(path)?.[1];
}

async function requestToken(moduleId: string, route: string, accessToken: string | undefined): Promise<CsrfToken> {
  const tokenPath = `/api/modules/${moduleId}${route}`;
  // A plain request on purpose: the token request must not go through the CSRF logic again.
  const res = await fetch(tokenPath, { method: 'GET', headers: accessToken === undefined ? {} : { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) {
    throw Object.assign(new Error(`The CSRF token of module "${moduleId}" could not be fetched: GET ${tokenPath} answered ${res.status}. The module declares this route as its csrf route: check that it answers { "header": "...", "token": "..." }.`), { status: res.status });
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = undefined;
  }
  const { header, token } = (typeof body === 'object' && body !== null ? body : {}) as { header?: unknown; token?: unknown };
  if (typeof header !== 'string' || header === '' || typeof token !== 'string' || token === '') {
    throw new Error(`The CSRF token of module "${moduleId}" is not usable: GET ${tokenPath} must answer { "header": "<header name>", "token": "<token>" }, it answered ${JSON.stringify(body)}.`);
  }
  return { header, token };
}

// The header to add to a call, or undefined when the module has no csrf route, the call only reads, or it is the token request itself.
export async function csrfHeaderFor(method: string, path: string, accessToken: string | undefined): Promise<Record<string, string> | undefined> {
  if (method === 'GET' || method === 'HEAD') {
    return undefined;
  }
  const moduleId = moduleOfPath(path);
  const route = moduleId === undefined ? undefined : routes.get(moduleId);
  if (moduleId === undefined || route === undefined || new URL(path, 'http://x').pathname === `/api/modules/${moduleId}${route}`) {
    return undefined;
  }
  let pending = tokens.get(moduleId);
  if (pending === undefined) {
    pending = requestToken(moduleId, route, accessToken);
    tokens.set(moduleId, pending);
    // A failed request is not kept: the next write tries again.
    pending.catch(() => {
      if (tokens.get(moduleId) === pending) {
        tokens.delete(moduleId);
      }
    });
  }
  const { header, token } = await pending;
  return { [header]: token };
}

// The module answered 403 csrf-invalid: its token is stale, the next call fetches a new one.
export function dropCsrfToken(path: string): void {
  const moduleId = moduleOfPath(path);
  if (moduleId !== undefined) {
    tokens.delete(moduleId);
  }
}

// The code of a module's refusal: `{ error: "code" }` or the nested `{ ok: false, error: { code, message } }`.
export function refusalCode(data: unknown): string | undefined {
  const error = (data as { error?: unknown } | undefined)?.error;
  if (typeof error === 'string') {
    return error;
  }
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' ? code : undefined;
}

// The text of a module's refusal: its `message` (top-level or inside a nested error), else the code.
export function refusalMessage(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  const { message, error } = data as { message?: unknown; error?: unknown };
  const nested = typeof error === 'object' && error !== null ? (error as { message?: unknown }).message : undefined;
  for (const candidate of [message, nested, refusalCode(data)]) {
    if (typeof candidate === 'string' && candidate !== '') {
      return candidate;
    }
  }
  return undefined;
}

// True when this answer says the token of the module is no longer valid (the one case a call is repeated).
export function isCsrfInvalid(status: number, data: unknown): boolean {
  return status === 403 && refusalCode(data) === 'csrf-invalid';
}
