import type { ActionRequestContext, ActionRequestHook, HostActionSpec } from '@wadeck-app/dsl-renderer';

// How the request of an action is built is the host's business (it owns the fetcher, the auth and the CSRF): the page runner of dsl-renderer calls
// this hook right before the fetcher (`beforeRequest` of GenericPageRunner) and sends what it returns. Placeholders `{key}` of the url, `strictParams`,
// `omitUrlParamsFromBody` and the optional query value `{key?}` are all here, so a new option of that kind needs no release of dsl-view.
// Keys of `$actions.<name>` this host reads; given to the runner (`hostActionKeys`) and to `check` (build-info.json).
export const HOST_ACTION_KEYS: readonly string[] = ['strictParams', 'omitUrlParamsFromBody'];

// Lenient mode (no strictParams): an empty placeholder is sent empty, said once per action and key.
const warned = new Set<string>();

const PLACEHOLDER = /\{([^}]+)\}/g;

function paramsOf(context: ActionRequestContext): Record<string, string> {
  const all: Record<string, string> = { ...context.routeParams };
  if (context.searchParams !== undefined) {
    for (const [key, value] of context.searchParams.entries()) {
      if (!(key in all)) {
        all[key] = value;
      }
    }
  }
  if (context.body !== undefined) {
    for (const [key, value] of Object.entries(context.body)) {
      if (!(key in all) && value != null) {
        all[key] = String(value);
      }
    }
  }
  return all;
}

export function shapeActionRequest(spec: HostActionSpec, context: ActionRequestContext): { url: string; body: Record<string, unknown> | undefined } {
  const strict = spec['strictParams'] === true;
  const template = context.urlTemplate;
  const params = paramsOf(context);
  const methodMatch = /^([A-Za-z]+)\s+(.*)$/.exec(template);
  const prefix = methodMatch === null ? '' : `${methodMatch[1]} `;
  const target = methodMatch === null ? template : methodMatch[2]!;
  // The first "?" outside a placeholder: the "?" of an optional {key?} is not the start of the query.
  const queryAt = target.replace(PLACEHOLDER, (m) => '_'.repeat(m.length)).indexOf('?');
  const pathPart = queryAt === -1 ? target : target.slice(0, queryAt);
  const queryPart = queryAt === -1 ? undefined : target.slice(queryAt + 1);

  const present = (key: string): boolean => params[key] !== undefined && params[key] !== '';
  const render = (key: string): string => {
    if (present(key)) {
      return strict ? encodeURIComponent(params[key]!) : params[key]!;
    }
    if (strict) {
      throw new Error(
        `[$ctx.${context.name}] URL placeholder {${key}} has no value in "${template}" (available: ${Object.keys(params).join(', ') || 'none'}). Pass it in the form data, the route or the query string, or fix $actions.${context.name}.url`,
      );
    }
    // Lenient legacy mode: an empty value is still sent, but never silently.
    const warnKey = `${context.name}:${key}`;
    if (!warned.has(warnKey)) {
      warned.add(warnKey);
      console.warn(`[app-core] $actions.${context.name}: URL placeholder {${key}} has no value, substituting an empty string. Set "strictParams: true" on the action to fail before the request instead.`);
    }
    return '';
  };
  const fill = (text: string): string =>
    text.replace(PLACEHOLDER, (_, key: string) => {
      if (key.endsWith('?')) {
        throw new Error(`[$ctx.${context.name}] "{${key}}" in "${template}": an optional placeholder is only allowed as the value of a query parameter (?name={${key}}); a path segment cannot be left out. Use {${key.slice(0, -1)}} or move it to the query.`);
      }
      return render(key);
    });

  let url = fill(pathPart);
  if (queryPart !== undefined) {
    const pairs: string[] = [];
    for (const pair of queryPart.split('&')) {
      const optional = [...pair.matchAll(PLACEHOLDER)].map((m) => m[1]!).filter((key) => key.endsWith('?'));
      if (optional.length === 0) {
        pairs.push(fill(pair));
        continue;
      }
      // An optional value that is absent or empty drops the whole pair; a present one is always encoded (new grammar, no legacy to keep).
      if (optional.some((key) => !present(key.slice(0, -1)))) {
        continue;
      }
      pairs.push(pair.replace(PLACEHOLDER, (_, key: string) => (key.endsWith('?') ? encodeURIComponent(params[key.slice(0, -1)]!) : render(key))));
    }
    if (pairs.length > 0) {
      url = `${url}?${pairs.join('&')}`;
    }
  }

  let body = context.body;
  if (spec['omitUrlParamsFromBody'] === true && body !== undefined) {
    // Only the fields the URL took from the form data: a route or query value of the same name was used instead and the field stays.
    const consumed = new Set<string>();
    for (const match of template.matchAll(PLACEHOLDER)) {
      const key = match[1]!.replace(/\?$/, '');
      if (!(key in context.routeParams) && !(context.searchParams?.has(key) ?? false) && key in body) {
        consumed.add(key);
      }
    }
    const rest = Object.fromEntries(Object.entries(body).filter(([key]) => !consumed.has(key)));
    body = Object.keys(rest).length > 0 ? rest : undefined;
  }
  return { url: `${prefix}${url}`, body };
}

export const beforeRequest: ActionRequestHook = shapeActionRequest;
