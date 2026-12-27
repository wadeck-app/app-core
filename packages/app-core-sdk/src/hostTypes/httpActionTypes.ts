import type { ActionCall, ActionType, ActionTypes, RunHandler } from '@wadeck-app/dsl-renderer';
import type { Fetcher } from './fetcher.js';
import { GET_ACTION, HTTP_ACTION, isAppPath, NAVIGATE_ACTION, splitMethod } from './httpAction.js';
import { buildHttpUrl } from './httpSource.js';

// The `http` (write), `get` (read) and `navigate` (client-side navigation) action types, sending through the fetcher in effect (auth, PIN and CSRF are the fetcher's). Descriptors and
// checks: httpAction.ts. The same request semantics as the untyped path (actionRequest.ts `shapeActionRequest`, and dsl-renderer's legacy row
// and batch handlers); the url grammar is httpSource.ts `buildHttpUrl`. `then` chains a handler of the page (`run`) after a successful request.

const PLACEHOLDER = /\{([^}]+)\}/g;

// Lenient mode (no strictParams): an empty placeholder is sent empty, said once per action and key (same as actionRequest.ts).
const warned = new Set<string>();

type Layer = 'row' | 'route' | 'query' | 'body';

// The values a call offers for `{key}`, with where each came from (omitUrlParamsFromBody needs it).
// named: route, then query string, then the body (shapeActionRequest's order). row: the clicked row first (legacy collectRowUrlParams), then route,
// query string, and the click body last. batch: route and query string only (the rows are many; their ids travel in the body).
function paramsOf(call: ActionCall): { values: Record<string, string>; from: Record<string, Layer> } {
  const values: Record<string, string> = {};
  const from: Record<string, Layer> = {};
  const add = (layer: Layer, key: string, value: unknown): void => {
    if (!(key in values) && value !== undefined && value !== null) {
      values[key] = String(value);
      from[key] = layer;
    }
  };
  if (call.kind === 'row' && call.row !== undefined) {
    for (const [key, value] of Object.entries(call.row)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        add('row', key, value);
      }
    }
  }
  for (const [key, value] of Object.entries(call.routeParams)) {
    add('route', key, value);
  }
  for (const [key, value] of call.searchParams?.entries() ?? []) {
    add('query', key, value);
  }
  if (call.kind !== 'batch') {
    for (const [key, value] of Object.entries(call.body ?? {})) {
      add('body', key, value);
    }
  }
  return { values, from };
}

// Only the params the url names: unlike a source, an action never appends the rest as a query string.
function usedKeys(target: string): string[] {
  return [...target.matchAll(PLACEHOLDER)].map((m) => m[1]!.replace(/\?$/, ''));
}

function fail(call: ActionCall, template: string, keys: string[], available: string[]): Error {
  const names = keys.map((key) => `{${key}}`).join(', ');
  const where = call.kind === 'row' ? `row keys: ${(call.row === undefined ? [] : Object.keys(call.row)).join(', ') || 'none'}; ` : '';
  return new Error(
    `[$actions.${call.name}] URL placeholder ${names} has no value in "${template}" (${where}available: ${available.join(', ') || 'none'}). Pass it in the form data, the route or the query string, or fix the url of ${call.name}.`,
  );
}

type Built = { url: string; body: Record<string, unknown> | undefined };

// Fills the placeholders of `target` from the call (`template` is what the error shows). Shared by the urls of http / get and the `to` of navigate.
function fill(spec: Readonly<Record<string, unknown>>, call: ActionCall, template: string, target: string, strictDefault: boolean): { url: string; values: Record<string, string>; from: Record<string, Layer> } {
  const { values, from } = paramsOf(call);
  const named: Record<string, string> = {};
  for (const key of usedKeys(target)) {
    if (key in values) {
      named[key] = values[key]!;
    }
  }
  const strict = spec['strictParams'] === undefined ? strictDefault : spec['strictParams'] === true;
  // `buildHttpUrl` throws on `{key?}` in the path.
  let built = buildHttpUrl(target, named);
  let url: string;
  if (built.ok) {
    url = built.url;
  } else if (strict) {
    throw fail(call, template, built.missing, Object.keys(values));
  } else {
    for (const key of built.missing) {
      const warnKey = `${call.name}:${key}`;
      if (!warned.has(warnKey)) {
        warned.add(warnKey);
        console.warn(`[app-core] $actions.${call.name}: URL placeholder {${key}} has no value, substituting an empty string. Set "strictParams: true" on the action to fail before the request instead.`);
      }
    }
    // The missing keys get a token that survives encoding, replaced by nothing once the url is built.
    const tokens = built.missing.map((key, index) => [key, `__missing${index}__`] as const);
    built = buildHttpUrl(target, { ...named, ...Object.fromEntries(tokens) });
    if (!built.ok) {
      throw fail(call, template, built.missing, Object.keys(values));
    }
    url = tokens.reduce((text, [, token]) => text.split(token).join(''), built.url);
  }
  return { url, values, from };
}

// Builds the request of one call: the url with its method prefix, and the body (named: the form data; row: the click body; batch: the ids).
function build(spec: Readonly<Record<string, unknown>>, call: ActionCall, strictDefault: boolean, kind: 'http' | 'get'): Built {
  const template = String(spec['url']);
  const { method, target } = splitMethod(template);
  const { url, from } = fill(spec, call, template, target, strictDefault);
  const prefix = kind === 'get' ? 'GET ' : method === undefined ? '' : `${method} `;
  let body: Record<string, unknown> | undefined;
  if (kind === 'get') {
    body = undefined;
  } else if (call.kind === 'batch') {
    const ids = (call.rows ?? []).map((row) => row['id']);
    body = call.option === undefined ? { ids } : { ids, option: call.option };
  } else {
    body = call.body;
    if (spec['omitUrlParamsFromBody'] === true && body !== undefined) {
      // Only the fields the url took from the body: a value of the same name from the row, route or query string was used instead and the field stays.
      const consumed = new Set(usedKeys(target).filter((key) => from[key] === 'body'));
      const rest = Object.fromEntries(Object.entries(body).filter(([key]) => !consumed.has(key)));
      body = Object.keys(rest).length > 0 ? rest : undefined;
    }
  }
  return { url: `${prefix}${url}`, body };
}

// `async` so that a fetcher (or a url that does not build) that throws before returning a promise is a rejection like any other; the error is
// the fetcher's own, so `status` and `code` reach the engine.
async function send(fetcher: Fetcher, request: Built, call: ActionCall): Promise<unknown> {
  return fetcher(request.url, call.kind === 'row' ? { id: String(call.row?.['id'] ?? '') } : undefined, request.body, undefined);
}

// A plain object (literal or null prototype): not an array, a class instance, a Date.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// `then`: once the request succeeded, runs another handler of the page with the response (a plain object, else {}) as its body. Its failure fails the action.
async function sendThen(fetcher: Fetcher, spec: Readonly<Record<string, unknown>>, request: Built, call: ActionCall, run: RunHandler): Promise<unknown> {
  const response = await send(fetcher, request, call);
  const then = spec['then'];
  if (typeof then === 'string' && then !== '') {
    await run(then, isPlainObject(response) ? response : {});
  }
  return response;
}

/** What the shell gives the types that act on the page: `navigate(path, { replace })` is the router's (react-router `useNavigate`). */
export interface ActionHost {
  navigate: (path: string, options: { replace: boolean }) => void;
}

/** The action types of the shell, over the fetcher in effect: `http` (write), `get` (read, for `$queries`) and `navigate` (needs `host.navigate`; without it the action rejects). */
export function createActionTypes(fetcher: Fetcher, host?: ActionHost): ActionTypes {
  const http: ActionType = {
    ...HTTP_ACTION,
    async execute(spec, call, run) {
      return sendThen(fetcher, spec, build(spec, call, false, 'http'), call, run);
    },
  };
  const get: ActionType = {
    ...GET_ACTION,
    async execute(spec, call, run) {
      if (call.kind === 'batch') {
        throw new Error(`[$actions.${call.name}] $type: get cannot run as a batch action (a read sends nothing): use $type: http.`);
      }
      return sendThen(fetcher, spec, build(spec, call, true, 'get'), call, run);
    },
  };
  const navigate: ActionType = {
    ...NAVIGATE_ACTION,
    async execute(spec, call) {
      if (host === undefined) {
        throw new Error(`[$actions.${call.name}] $type: navigate has no router to use: the host that creates the action types must pass { navigate } (createActionTypes(fetcher, { navigate })).`);
      }
      const template = String(spec['to']);
      const { url } = fill(spec, call, template, template, false);
      // The filled path is judged again: a value from the form or the query string must not turn it into an external target.
      if (!isAppPath(url)) {
        throw new Error(`[$actions.${call.name}] navigate target "${url}" (from "${template}") is not an application path starting with a single "/": external urls, "//host" and schemes are refused. Fix "to" or the value that fills it.`);
      }
      host.navigate(url, { replace: spec['replace'] === true });
    },
  };
  return { http, get, navigate };
}
