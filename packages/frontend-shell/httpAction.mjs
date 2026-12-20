// The `http` and `get` action types of the shell, the part with no React and no DOM: the descriptors (keys, access, check). One file for the shell
// (src/actions/httpActionTypes.ts runs them) and for `app-core check` (app-core-cli/src/viewDiagnostics.ts judges `$type: http` / `get` entries with it).
// A .mjs with a .d.mts, like httpSource.mjs: the CLI's tsc cannot read a .ts outside its rootDir. The url grammar is httpSource.mjs's `buildHttpUrl`.
import { buildHttpUrl } from './httpSource.mjs';

const METHOD_PREFIX = /^([A-Za-z]+)\s+(.*)$/s;

/** "POST /api/x/{id}" to `{ method: 'POST', target: '/api/x/{id}' }`; no prefix: `method` is undefined and the fetcher reads it as GET. */
export function splitMethod(url) {
  const match = METHOD_PREFIX.exec(url);
  return match === null ? { method: undefined, target: url } : { method: match[1], target: match[2] };
}

// The shared part of both checks: the url is a non-empty string and its grammar is valid (buildHttpUrl throws on `{key?}` in the path).
function checkUrl(spec, error, kind) {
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

function checkFlag(spec, key, error) {
  if (spec[key] !== undefined && typeof spec[key] !== 'boolean') {
    error(`"${key}" must be true or false, got ${JSON.stringify(spec[key])}.`);
  }
}

function validateHttp(name, spec) {
  const problems = [];
  const error = (message) => problems.push({ message });
  const parts = checkUrl(spec, error, 'http');
  if (parts !== undefined && parts.method === undefined) {
    error(`url "${spec['url']}" has no method: a write type that would send a GET is a mistake. Write the method: url: "POST ${parts.target}" (or use $type: get for a read).`);
  }
  checkFlag(spec, 'strictParams', error);
  checkFlag(spec, 'omitUrlParamsFromBody', error);
  return problems;
}

function validateGet(name, spec) {
  const problems = [];
  const error = (message) => problems.push({ message });
  const parts = checkUrl(spec, error, 'get');
  if (parts !== undefined && parts.method !== undefined && parts.method.toUpperCase() !== 'GET') {
    error(`url "${spec['url']}" uses ${parts.method}: $type: get only reads, use $type: http for writes.`);
  }
  checkFlag(spec, 'strictParams', error);
  return problems;
}

/** `$type: http`: a request that may change something (`$actions` only). */
export const HTTP_ACTION = { specKeys: ['url', 'strictParams', 'omitUrlParamsFromBody'], access: 'write', validate: validateHttp, typeOf: () => ({ body: { typeExpr: 'Record<string, unknown>' }, response: { typeExpr: 'unknown' } }) };

/** `$type: get`: a read (`$queries`, or an `$actions` entry that only reads). `strictParams` defaults to true here (a read fails before the request). */
export const GET_ACTION = { specKeys: ['url', 'strictParams'], access: 'read', validate: validateGet, typeOf: () => ({ response: { typeExpr: 'unknown' } }) };
