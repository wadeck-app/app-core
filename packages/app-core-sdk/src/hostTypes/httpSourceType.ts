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

// The last answer of each request, per fetcher: a page mounted again (a module republished, a route change back) shows it at once and refreshes behind, instead of going
// back to "loading" (the user's complaint: agents, then log, reload at every change). Memory only, at most REMEMBER_MAX requests and REMEMBER_MAX_AGE_MS old, emptied on
// lock and logout (forgetRememberedSources). Another fetcher (a scenario's) never sees it.
const REMEMBER_MAX = 200;
const REMEMBER_MAX_AGE_MS = 10 * 60_000;
let remembered = new WeakMap<Fetcher, Map<string, { data: unknown; at: number }>>();

function rememberedOf(fetcher: Fetcher): Map<string, { data: unknown; at: number }> {
  let map = remembered.get(fetcher);
  if (map === undefined) {
    map = new Map();
    remembered.set(fetcher, map);
  }
  return map;
}

/** Forgets every remembered answer (the shell calls it when the dashboard is locked or the user logs out). */
export function forgetRememberedSources(): void {
  remembered = new WeakMap();
}

// The `http` source type, reading through the fetcher in effect (auth, PIN and CSRF are the fetcher's). Descriptor: httpSource.ts.
export function createHttpSourceType(fetcher: Fetcher): SourceType {
  const cache = cacheOf(fetcher);
  const last = rememberedOf(fetcher);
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
      // The newest request answered. An answer is dropped only when a newer one is already shown: dropping it because a newer request merely started
      // would show nothing, ever, when each request lasts longer than `poll`.
      let applied = 0;
      const load = (polled: boolean): void => {
        const mine = ++sequence;
        if (!polled && ttl !== undefined) {
          const hit = cache.get(url);
          if (hit !== undefined && Date.now() - hit.at < hit.ttl) {
            emit.data(hit.data);
            return;
          }
        }
        // A request already answered shows its last answer at once and is refreshed behind, without going back to loading.
        const before = polled ? undefined : last.get(url);
        if (before !== undefined && Date.now() - before.at < REMEMBER_MAX_AGE_MS) {
          emit.data(before.data);
        } else {
          emit.loading();
        }
        // `async` so that a fetcher that throws before returning a promise is a failure like any other.
        void (async () => fetcher(url, undefined, undefined, undefined))().then(
          (data) => {
            if (cancelled || mine < applied) {
              return;
            }
            applied = mine;
            if (!polled && ttl !== undefined) {
              cache.set(url, { data, at: Date.now(), ttl });
            }
            last.delete(url);
            last.set(url, { data, at: Date.now() });
            if (last.size > REMEMBER_MAX) {
              last.delete(last.keys().next().value as string);
            }
            emit.data(data);
          },
          (error: unknown) => {
            if (!cancelled && mine >= applied) {
              applied = mine;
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
