import type { SourceEmitter, SourceType } from '@wadeck-app/dsl-renderer';
import type { Fetcher } from './fetcher.js';
import { HTTP_SOURCE_KEYS, buildHttpUrl, httpSourceTypeOf, parseDurationMs, validateHttpSource } from './httpSource.js';

// Answers kept for `cache`, per fetcher (a scenario's fetcher never reads or fills what the real one stored), keyed by the request url.
const caches = new WeakMap<Fetcher, Map<string, { data: unknown; at: number; ttl: number }>>();

function cacheOf(fetcher: Fetcher): Map<string, { data: unknown; at: number; ttl: number }> {
  let cache = caches.get(fetcher);
  if (cache === undefined) {
    cache = new Map();
    caches.set(fetcher, cache);
  }
  return cache;
}

// The `http` source type, reading through the fetcher in effect (auth, PIN and CSRF are the fetcher's). Descriptor: httpSource.ts.
export function createHttpSourceType(fetcher: Fetcher): SourceType {
  const cache = cacheOf(fetcher);
  // Lenient mode: the skipped source is said once, not at every resolve of the page.
  const warned = new Set<string>();
  return {
    specKeys: HTTP_SOURCE_KEYS,
    validate: validateHttpSource,
    typeOf: httpSourceTypeOf,
    subscribe(spec: Readonly<Record<string, unknown>>, params: Readonly<Record<string, string>>, emit: SourceEmitter): () => void {
      const template = String(spec['url']);
      let built: ReturnType<typeof buildHttpUrl>;
      try {
        built = buildHttpUrl(template, params);
      } catch (error) {
        emit.error(error);
        return () => {};
      }
      if (!built.ok) {
        const keys = built.missing.map((key) => `{${key}}`).join(', ');
        if (spec['strictParams'] === true) {
          emit.error(new Error(`URL placeholder ${keys} has no value in "${template}" (params: ${Object.keys(params).join(', ') || 'none'}). Give it in params: { ... } of the source, or fix the url.`));
        } else if (!warned.has(template)) {
          warned.add(template);
          console.warn(`[app-core] $type: http source "${template}" not requested: path placeholder(s) ${built.missing.map((key) => `"${key}"`).join(', ')} resolved to empty. Set "strictParams: true" on the source to get an error instead.`);
        }
        return () => {};
      }
      warned.delete(template);
      const url = built.url;
      const pollMs = typeof spec['poll'] === 'string' ? parseDurationMs(spec['poll']) : undefined;
      const ttl = typeof spec['cache'] === 'string' ? parseDurationMs(spec['cache']) : undefined;
      let cancelled = false;
      let sequence = 0;
      const load = (polled: boolean): void => {
        const mine = ++sequence;
        if (!polled && ttl !== undefined) {
          const hit = cache.get(url);
          if (hit !== undefined && Date.now() - hit.at < hit.ttl) {
            emit.data(hit.data);
            return;
          }
        }
        emit.loading();
        // `async` so that a fetcher that throws before returning a promise is a failure like any other.
        void (async () => fetcher(url, undefined, undefined, undefined))().then(
          (data) => {
            if (cancelled || mine !== sequence) {
              return;
            }
            if (!polled && ttl !== undefined) {
              cache.set(url, { data, at: Date.now(), ttl });
            }
            emit.data(data);
          },
          (error: unknown) => {
            if (!cancelled && mine === sequence) {
              emit.error(error);
            }
          },
        );
      };
      let timer: ReturnType<typeof setInterval> | undefined;
      const stopTimer = (): void => {
        if (timer !== undefined) {
          clearInterval(timer);
          timer = undefined;
        }
      };
      const startTimer = (): void => {
        if (pollMs !== undefined && !document.hidden) {
          timer = setInterval(() => load(true), pollMs);
        }
      };
      // A hidden tab polls nothing; coming back, one reload brings the data up to date before the timer resumes.
      const onVisibilityChange = (): void => {
        stopTimer();
        if (!document.hidden) {
          load(true);
          startTimer();
        }
      };
      load(false);
      if (pollMs !== undefined) {
        startTimer();
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
      return () => {
        cancelled = true;
        stopTimer();
        document.removeEventListener('visibilitychange', onVisibilityChange);
      };
    },
  };
}
