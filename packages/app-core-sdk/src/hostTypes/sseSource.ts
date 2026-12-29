// The `sse` source type, the part with no React and no DOM: the keys, their check and the data shape. Used by `createSseSourceType`
// (sseSourceType.ts) and by `app-core check` (app-core-cli/src/check).
import { optionalPlaceholderProblem, type Problem, type TypeExpr } from './httpSource.js';

export const SSE_SOURCE_KEYS: readonly string[] = ['url', 'resetEvent', 'strictParams'];

/** The data of an `sse` source. `generation` changes each time the lines are started over (new params, `resetEvent`, replay after a reconnect). */
export interface SseData {
  lines: string[];
  connected: boolean;
  generation: number;
}

// Names EventSource fires itself: listening to one as `resetEvent` would empty the lines at every message or reconnect.
const RESERVED_EVENTS = ['message', 'open', 'error'];

/** Checks one `$type: sse` entry whose keys are known. `[]` when it is fine. */
export function validateSseSource(name: string, spec: Readonly<Record<string, unknown>>): Problem[] {
  const problems: Problem[] = [];
  const error = (message: string): void => void problems.push({ message: `$sources.${name}: ${message}` });
  const url = spec['url'];
  if (url === undefined) {
    error('"url" is required for $type: sse. Write url: /api/modules/<id>/... (placeholders {name} are filled from params).');
  } else if (typeof url !== 'string' || url === '') {
    error(`"url" must be a non-empty string, got ${JSON.stringify(url)}.`);
  } else {
    const bad = optionalPlaceholderProblem(url);
    if (bad !== undefined) {
      error(bad);
    }
  }
  const resetEvent = spec['resetEvent'];
  if (resetEvent !== undefined && (typeof resetEvent !== 'string' || resetEvent === '' || RESERVED_EVENTS.includes(resetEvent))) {
    error(`"resetEvent" must be the name of a server event other than ${RESERVED_EVENTS.join(', ')}, got ${JSON.stringify(resetEvent)}.`);
  }
  if (spec['strictParams'] !== undefined && typeof spec['strictParams'] !== 'boolean') {
    error(`"strictParams" must be true or false, got ${JSON.stringify(spec['strictParams'])}.`);
  }
  return problems;
}

export function sseSourceTypeOf(_name: string, _spec: Readonly<Record<string, unknown>>): TypeExpr {
  return { typeExpr: '{ lines: string[]; connected: boolean; generation: number }' };
}
