import type { SourceEmitter, SourceType } from '@wadeck-app/dsl-renderer';
import { buildHttpUrl } from './httpSource.js';
import { SSE_SOURCE_KEYS, sseSourceTypeOf, validateSseSource, type SseData } from './sseSource.js';

// Messages arriving together (the replay of a whole log) are emitted once, not one render per line.
const FLUSH_MS = 100;
// Terminal colour sequences a process wrote would show as "[90m" around the text.
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;

export interface SseSourceOptions {
  /** Why no stream can be opened here (a scenario has no mock stream): the source fails with this text. */
  unavailable?: string;
}

// The `sse` source type. EventSource sends no header of the host's: the route must be readable with what the browser sends by itself.
export function createSseSourceType(options: SseSourceOptions = {}): SourceType {
  // Counted over all subscriptions, so that new params never give back a generation the page already saw.
  let generations = 0;
  const warned = new Set<string>();
  return {
    specKeys: SSE_SOURCE_KEYS,
    validate: validateSseSource,
    typeOf: sseSourceTypeOf,
    subscribe(spec: Readonly<Record<string, unknown>>, params: Readonly<Record<string, string>>, emit: SourceEmitter): () => void {
      const template = String(spec['url']);
      const none = (): void => {};
      if (options.unavailable !== undefined) {
        emit.error(new Error(`$type: sse source "${template}": ${options.unavailable}`));
        return none;
      }
      let built: ReturnType<typeof buildHttpUrl>;
      try {
        built = buildHttpUrl(template, params);
      } catch (error) {
        emit.error(error);
        return none;
      }
      if (!built.ok) {
        const keys = built.missing.map((key) => `{${key}}`).join(', ');
        const what = `URL placeholder ${keys} has no value in "${template}" (params: ${Object.keys(params).join(', ') || 'none'}). Give it in params: { ... } of the source, or fix the url.`;
        if (spec['strictParams'] === true) {
          emit.error(new Error(what));
        } else if (!warned.has(template)) {
          warned.add(template);
          console.warn(`[app-core] $type: sse source not opened: ${what}`);
        }
        return none;
      }
      warned.delete(template);
      const url = built.url;
      let lines: string[] = [];
      let generation = ++generations;
      let connected = false;
      let received = false;
      let resumable = false;
      let lost = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const flush = (): void => {
        clearTimeout(timer);
        timer = undefined;
        const data: SseData = { lines: [...lines], connected, generation };
        emit.data(data);
      };
      const startOver = (): void => {
        lines = [];
        generation = ++generations;
        received = false;
      };
      const source = new EventSource(url);
      flush();
      source.onopen = () => {
        // A server that sends no event ids cannot resume: it replays from the start, and the lines would be doubled.
        if (lost && !resumable && received) {
          startOver();
        }
        lost = false;
        connected = true;
        flush();
      };
      source.onmessage = (event: MessageEvent<string>) => {
        connected = true;
        received = true;
        resumable = resumable || event.lastEventId !== '';
        lines.push(event.data.replace(ANSI, ''));
        timer ??= setTimeout(flush, FLUSH_MS);
      };
      if (typeof spec['resetEvent'] === 'string') {
        source.addEventListener(spec['resetEvent'], () => {
          startOver();
          flush();
        });
      }
      source.onerror = () => {
        lost = true;
        connected = false;
        // 2 = CLOSED: the browser gives up (not a 200 event stream). Without lines to keep, the failure is shown.
        if (source.readyState === 2) {
          const message = `$type: sse source: GET ${url} is not a readable event stream (the browser stopped trying). Check that the route exists, answers text/event-stream and needs no PIN unlock (EventSource sends no Authorization header).`;
          if (lines.length === 0) {
            clearTimeout(timer);
            emit.error(new Error(message));
            return;
          }
          console.error(`[app-core] ${message}`);
        }
        flush();
      };
      return () => {
        clearTimeout(timer);
        source.close();
      };
    },
  };
}
