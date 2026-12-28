import { usePolling } from '../http/usePolling.js';
import { setModuleCsrfRoutes } from '../http/csrf.js';
import { fetchWithRetry } from '../http/fetchRetry.js';
import { onOtherModuleBuild, setModuleBuilds } from '../http/moduleBuild.js';
import type { ModulesResponse } from './types.js';

async function fetchModules(): Promise<ModulesResponse> {
  // Rides out a restart of the server (fetchRetry.ts); the poll keeps the last list while this throws (usePolling).
  const res = await fetchWithRetry('/api/modules', {});
  if (!res.ok) {
    throw new Error(`GET /api/modules failed: ${res.status}`);
  }
  const modules = (await res.json()) as ModulesResponse;
  // The fetcher needs the csrf routes before the first write of a page, and a module update can change them.
  setModuleCsrfRoutes(modules.modules);
  setModuleBuilds(modules.modules);
  return modules;
}

function isEqual(a: ModulesResponse, b: ModulesResponse): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// The server says when its list of modules changed (routes/modulesEvents.ts): the list is fetched at once, so a module that was rebuilt shows up in
// well under a second instead of at the next poll (2 s growing to 60 s). The browser reconnects by itself; the poll is the fallback.
export const MODULES_EVENTS_URL = '/api/events/modules';

export function subscribeToModuleChanges(refresh: () => void, create: (url: string) => EventSource = (url) => new EventSource(url)): () => void {
  if (typeof EventSource === 'undefined') {
    // No push in this browser: the poll alone, said once.
    console.warn(`[app-core] this browser has no EventSource: the list of modules is refreshed by polling only (${MODULES_EVENTS_URL} is not used).`);
    return () => undefined;
  }
  let source: EventSource;
  let stopped = false;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = (): void => {
    source = create(MODULES_EVENTS_URL);
    source.addEventListener('modules', refresh);
    // The server is back: the list is fetched at once (an event sent while it was away was lost).
    source.addEventListener('open', () => {
      if (failed) {
        failed = false;
        refresh();
      }
    });
    source.addEventListener('error', () => {
      failed = true;
      // The browser reconnects by itself after a dropped connection, but NOT after a refusal (a 502 of the dev proxy while the server restarts):
      // the stream is then closed for good, so it is opened again here.
      if (!stopped && source.readyState === 2 && timer === undefined) {
        source.close();
        timer = setTimeout(() => {
          timer = undefined;
          if (!stopped) {
            open();
          }
        }, REOPEN_AFTER_MS);
      }
    });
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    source.close();
  };
}

const REOPEN_AFTER_MS = 3000;

// The two reasons to read the list at once: the server says it changed, or a module answered with a build the list does not have.
function subscribeToUpdates(refresh: () => void): () => void {
  const stops = [subscribeToModuleChanges(refresh), onOtherModuleBuild(refresh)];
  return () => stops.forEach((stop) => stop());
}

export function useModules(): { data: ModulesResponse | undefined; error: unknown } {
  return usePolling<ModulesResponse>({ fetchFn: fetchModules, isEqual, subscribe: subscribeToUpdates });
}
