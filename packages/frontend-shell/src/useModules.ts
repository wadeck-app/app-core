import { usePolling } from './usePolling.js';
import { setModuleCsrfRoutes } from './csrf.js';
import type { ModulesResponse } from './types.js';

async function fetchModules(): Promise<ModulesResponse> {
  const res = await fetch('/api/modules');
  if (!res.ok) {
    throw new Error(`GET /api/modules failed: ${res.status}`);
  }
  const modules = (await res.json()) as ModulesResponse;
  // The fetcher needs the csrf routes before the first write of a page, and a module update can change them.
  setModuleCsrfRoutes(modules.modules);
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
  const source = create(MODULES_EVENTS_URL);
  source.addEventListener('modules', refresh);
  return () => source.close();
}

export function useModules(): { data: ModulesResponse | undefined; error: unknown } {
  return usePolling<ModulesResponse>({ fetchFn: fetchModules, isEqual, subscribe: subscribeToModuleChanges });
}
