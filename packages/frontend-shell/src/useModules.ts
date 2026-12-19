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

export function useModules(): { data: ModulesResponse | undefined; error: unknown } {
  return usePolling<ModulesResponse>({ fetchFn: fetchModules, isEqual });
}
