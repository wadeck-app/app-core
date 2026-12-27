// The `http`, `get` and `navigate` action types of a host (the shell, a standalone page), the part with no React and no DOM: the descriptors (keys, access, check). One file for the shell
// (src/actions/httpActionTypes.ts runs them) and for `app-core check` (app-core-cli/src/check/views/viewDiagnostics.ts judges `$type: http` / `get` entries with it).
// The url grammar is httpSource.ts's `buildHttpUrl`.
import { buildHttpUrl, type Problem, type TypeExpr } from './httpSource.js';

type Spec = Readonly<Record<string, unknown>>;
type ErrorFn = (message: string) => void;

/** The shape the engine reads (dsl-renderer's ActionType minus `execute`, which a host adds). */
export interface HttpActionDescriptor {
  specKeys: readonly string[];
  access: 'read' | 'write';
  validate(name: string, spec: Spec, actionNames: readonly string[]): Problem[];
  typeOf(name: string, spec: Spec): { body?: TypeExpr; response?: TypeExpr };
}

const METHOD_PREFIX = /^([A-Za-z]+)\s+(.*)$/s;

/** "POST /api/x/{id}" to `{ method: 'POST', target: '/api/x/{id}' }`; no prefix: `method` is undefined and the fetcher reads it as GET. */
export function splitMethod(url: string): { method: string | undefined; target: string } {
  const match = METHOD_PREFIX.exec(url);
  return match === null ? { method: undefined, target: url } : { method: match[1], target: match[2] };
}

// The shared part of both checks: the url is a non-empty string and its grammar is valid (buildHttpUrl throws on `{key?}` in the path).
function checkUrl(spec: Spec, error: ErrorFn, kind: 'http' | 'get'): { method: string | undefined; target: string } | undefined {
  const url = spec['url'];
  if (url === undefined) {
    error(`"url" is required for $type: ${kind}. Write url: ${kind === 'get' ? '/api/modules/<id>/...' : 'POST /api/modules/<id>/...'} (placeholders {name} are filled from the route, the query string and the form data).`);
    return undefined;
  }
  if (typeof url !== 'string' || url === '') {
    error(`"url" must be a non-empty string, got ${JSON.stringify(url)}.`);
    return undefined;
  }
  const parts = splitMethod(url);
  try {
    buildHttpUrl(parts.target, {});
  } catch (failure) {
    error(failure instanceof Error ? failure.message : String(failure));
  }
  return parts;
}

function checkFlag(spec: Spec, key: string, error: ErrorFn): void {
  if (spec[key] !== undefined && typeof spec[key] !== 'boolean') {
    error(`"${key}" must be true or false, got ${JSON.stringify(spec[key])}.`);
  }
}

// `then: "<handler>"`: another handler of the page, run with the response once the request succeeded.
function checkThen(name: string, spec: Spec, actionNames: readonly string[], error: ErrorFn): void {
  const then = spec['then'];
  if (then === undefined) {
    return;
  }
  if (typeof then !== 'string' || then === '') {
    error(`"then" must be the name of another $actions / $queries entry, got ${JSON.stringify(then)}.`);
  } else if (then === name) {
    error(`"then" names the action itself ("${then}"), which would run forever: name another handler of the page.`);
  } else if (!actionNames.includes(then)) {
    error(`"then" names "${then}", which is not a handler of this page. Known handlers: ${actionNames.filter((n) => n !== name).join(', ') || 'none'}.`);
  }
}

function validateHttp(name: string, spec: Spec, actionNames: readonly string[] = []): Problem[] {
  const problems: Problem[] = [];
  const error: ErrorFn = (message) => void problems.push({ message });
  const parts = checkUrl(spec, error, 'http');
  if (parts !== undefined && parts.method === undefined) {
    error(`url "${spec['url']}" has no method: a write type that would send a GET is a mistake. Write the method: url: "POST ${parts.target}" (or use $type: get for a read).`);
  }
  checkFlag(spec, 'strictParams', error);
  checkFlag(spec, 'omitUrlParamsFromBody', error);
  checkThen(name, spec, actionNames, error);
  return problems;
}

function validateGet(name: string, spec: Spec, actionNames: readonly string[] = []): Problem[] {
  const problems: Problem[] = [];
  const error: ErrorFn = (message) => void problems.push({ message });
  const parts = checkUrl(spec, error, 'get');
  if (parts !== undefined && parts.method !== undefined && parts.method.toUpperCase() !== 'GET') {
    error(`url "${spec['url']}" uses ${parts.method}: $type: get only reads, use $type: http for writes.`);
  }
  checkFlag(spec, 'strictParams', error);
  checkThen(name, spec, actionNames, error);
  const response = spec['response'];
  if (response !== undefined && (typeof response !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(response))) {
    error(`"response" must be the name of a type exported by src/commons/dsl-types.ts (a TypeScript identifier such as TaskList), got ${JSON.stringify(response)}.`);
  }
  return problems;
}

// A navigate target stays inside the app: one leading "/", no "//host", no backslash trick, no scheme anywhere (a "?next=https://..." is a redirect).
const NOT_AN_APP_PATH = /^\/[\\/]|:\/\/|^[A-Za-z][A-Za-z0-9+.-]*:/;

function validateNavigate(_name: string, spec: Spec): Problem[] {
  const problems: Problem[] = [];
  const error: ErrorFn = (message) => void problems.push({ message });
  const to = spec['to'];
  if (to === undefined) {
    error('"to" is required for $type: navigate. Write to: "/<module-page>/{id}" (placeholders {name} are filled from the row, the route, the query string and the form data).');
  } else if (typeof to !== 'string' || to === '') {
    error(`"to" must be a non-empty string, got ${JSON.stringify(to)}.`);
  } else if (!to.startsWith('/') || NOT_AN_APP_PATH.test(to)) {
    error(`"to" must be an application path starting with a single "/", got ${JSON.stringify(to)}: external urls, "//host", backslashes and schemes (javascript:, https:) are refused. Write to: "/<path>".`);
  } else {
    try {
      buildHttpUrl(to, {});
    } catch (failure) {
      error(failure instanceof Error ? failure.message : String(failure));
    }
  }
  checkFlag(spec, 'replace', error);
  checkFlag(spec, 'strictParams', error);
  return problems;
}

/** Is `to` (after its placeholders are filled) still an application path? The runtime check behind the same rule. */
export function isAppPath(to: string): boolean {
  return to.startsWith('/') && !NOT_AN_APP_PATH.test(to);
}

/** `$type: http`: a request that may change something (`$actions` only). */
export const HTTP_ACTION: HttpActionDescriptor = { specKeys: ['url', 'strictParams', 'omitUrlParamsFromBody', 'then'], access: 'write', validate: validateHttp, typeOf: () => ({ body: { typeExpr: 'Record<string, unknown>' }, response: { typeExpr: 'unknown' } }) };

/** `$type: get`: a read (`$queries`, or an `$actions` entry that only reads). `strictParams` defaults to true here (a read fails before the request). */
export const GET_ACTION: HttpActionDescriptor = { specKeys: ['url', 'strictParams', 'then', 'response'], access: 'read', validate: validateGet, typeOf: () => ({ response: { typeExpr: 'unknown' } }) };

/** `$type: navigate`: client-side navigation inside the app (`$actions` only); nothing is sent, nothing comes back. */
export const NAVIGATE_ACTION: HttpActionDescriptor = { specKeys: ['to', 'replace', 'strictParams'], access: 'write', validate: validateNavigate, typeOf: () => ({ body: { typeExpr: 'Record<string, unknown>' } }) };
