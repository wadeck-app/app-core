// The `http` source type, the part with no React and no DOM: the keys, their check and the url builder. One source for the shell, for any other host
// (`createHttpSourceType`, httpSourceType.ts) and for `app-core check` (app-core-cli/src/check/views/viewDiagnostics.ts judges `$type: http` entries with it).

export interface TypeExpr {
  typeExpr: string;
  imports?: readonly string[];
}

export interface Problem {
  message: string;
  severity?: 'error' | 'warning';
}

export type BuiltUrl = { ok: true; url: string } | { ok: false; missing: string[] };

// `response` names the type of the data (exported by the module's `src/commons/dsl-types.ts`); `app-core-cli check` types the source with it (typedBindings.ts).
// `pollWhen` is listed so that `validate` can answer it with the alternatives, instead of the bare "unknown key".
export const HTTP_SOURCE_KEYS: readonly string[] = ['url', 'poll', 'cache', 'strictParams', 'pollWhen', 'response'];

const DURATION_UNIT_MS: Record<string, number> = { s: 1000, m: 60_000 };

// "30s" / "5m" to milliseconds, undefined when the text is not in that form (the same forms as the legacy `poll` and `cache`).
export function parseDurationMs(text: string): number | undefined {
  const match = /^(\d+)([sm])$/.exec(text);
  return match === null ? undefined : parseInt(match[1]!, 10) * DURATION_UNIT_MS[match[2]!]!;
}

const PLACEHOLDER = /\{([^}]+)\}/g;

// Where the query starts: the first "?" outside a placeholder (the "?" of `{key?}` is not one).
function splitQuery(url: string): { path: string; query: string | undefined } {
  const at = url.replace(PLACEHOLDER, (m) => '_'.repeat(m.length)).indexOf('?');
  return at === -1 ? { path: url, query: undefined } : { path: url.slice(0, at), query: url.slice(at + 1) };
}

function optionalInPath(url: string): string | undefined {
  const found = [...splitQuery(url).path.matchAll(PLACEHOLDER)].find((m) => m[1]!.endsWith('?'));
  return found === undefined ? undefined : found[1]!.slice(0, -1);
}

function pathMessage(key: string, url: string): string {
  return `"{${key}?}" in "${url}": an optional placeholder is only allowed as the value of a query parameter (?name={${key}?}); a path segment cannot be left out. Write {${key}} or move it to the query.`;
}

/** Why `url` is refused for an optional placeholder in its path, undefined when it has none. */
export function optionalPlaceholderProblem(url: string): string | undefined {
  const bad = optionalInPath(url);
  return bad === undefined ? undefined : pathMessage(bad, url);
}

/**
 * The request url of a source: `{key}` (required, encoded) filled from `params`, `{key?}` as a query value (the whole pair is dropped when the value is
 * absent or empty), the params no placeholder used appended as a query string (empty ones skipped).
 * `{ ok: false, missing }` when required placeholders have no value: the caller decides (error or skip). Throws on `{key?}` in the path.
 */
export function buildHttpUrl(url: string, params: Readonly<Record<string, string>>): BuiltUrl {
  const bad = optionalPlaceholderProblem(url);
  if (bad !== undefined) {
    throw new Error(bad);
  }
  const present = (key: string): boolean => params[key] !== undefined && params[key] !== '';
  const used = new Set<string>();
  const missing: string[] = [];
  const fill = (text: string): string =>
    text.replace(PLACEHOLDER, (_: string, key: string) => {
      used.add(key);
      if (!present(key)) {
        if (!missing.includes(key)) {
          missing.push(key);
        }
        return '';
      }
      return encodeURIComponent(params[key]!);
    });
  const { path, query } = splitQuery(url);
  let result = fill(path);
  if (query !== undefined) {
    const pairs: string[] = [];
    for (const pair of query.split('&')) {
      const optional = [...pair.matchAll(PLACEHOLDER)].map((m) => m[1]!).filter((key) => key.endsWith('?'));
      if (optional.length === 0) {
        pairs.push(fill(pair));
        continue;
      }
      for (const key of optional) {
        used.add(key.slice(0, -1));
      }
      if (optional.some((key) => !present(key.slice(0, -1)))) {
        continue;
      }
      pairs.push(pair.replace(PLACEHOLDER, (_: string, key: string) => encodeURIComponent(params[key.endsWith('?') ? key.slice(0, -1) : key]!)));
    }
    if (pairs.length > 0) {
      result = `${result}?${pairs.join('&')}`;
    }
  }
  if (missing.length > 0) {
    return { ok: false, missing };
  }
  const extra = Object.entries(params)
    .filter(([key, value]) => !used.has(key) && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  if (extra.length > 0) {
    result = `${result}${result.includes('?') ? '&' : '?'}${extra.join('&')}`;
  }
  return { ok: true, url: result };
}

/** Checks one `$type: http` entry whose keys are known. `[]` when it is fine. */
export function validateHttpSource(name: string, spec: Readonly<Record<string, unknown>>): Problem[] {
  const where = `$sources.${name}`;
  const problems: Problem[] = [];
  const error = (message: string): void => void problems.push({ message: `${where}: ${message}` });
  const url = spec['url'];
  if (url === undefined) {
    error('"url" is required for $type: http. Write url: /api/modules/<id>/... (placeholders {name} are filled from params).');
  } else if (typeof url !== 'string' || url === '') {
    error(`"url" must be a non-empty string, got ${JSON.stringify(url)}.`);
  } else {
    const bad = optionalInPath(url);
    if (bad !== undefined) {
      error(pathMessage(bad, url));
    }
  }
  const duration = (key: string, example: string): void => {
    const value = spec[key];
    if (value === undefined) {
      return;
    }
    if (typeof value !== 'string') {
      error(`"${key}" must be a string like ${example}, got ${JSON.stringify(value)}.`);
    } else if (parseDurationMs(value) === undefined) {
      error(`"${key}" ${JSON.stringify(value)} is not a duration: write seconds or minutes such as ${example}.`);
    }
  };
  duration('poll', '"5s" or "1m"');
  duration('cache', '"30s" or "5m"');
  if (spec['strictParams'] !== undefined && typeof spec['strictParams'] !== 'boolean') {
    error(`"strictParams" must be true or false, got ${JSON.stringify(spec['strictParams'])}.`);
  }
  const response = spec['response'];
  if (response !== undefined && (typeof response !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(response))) {
    error(`"response" must be the name of a type exported by src/commons/dsl-types.ts (a TypeScript identifier such as TaskList), got ${JSON.stringify(response)}.`);
  }
  if (spec['pollWhen'] !== undefined) {
    error('"pollWhen" is not supported by $type: http: drop pollWhen or keep this source on the legacy form (no $type).');
  }
  return problems;
}

// `unknown`, for the hosts that read the entry without the module (viewDiagnostics.ts). `app-core-cli check` builds its own `typeOf` (typedBindings.ts) from `response`.
export function httpSourceTypeOf(_name: string, _spec: Readonly<Record<string, unknown>>): TypeExpr {
  return { typeExpr: 'unknown' };
}
