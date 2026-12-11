import { createRegistry, type ComponentRegistryEntry } from '@wadeck-app/dsl-renderer';
import { allEntries } from './generated/entries.js';

// Real dsl-ui component catalogue, auto-generated at build time by
// @wadeck-app/dsl-renderer's entriesGenerator (see vite.config.ts). Modules add
// their own components at runtime (dsl-lib) under a `<moduleId>:` prefix.
export const appRegistry = createRegistry(allEntries);

const keysByModule = new Map<string, string[]>();

export function unregisterModuleEntries(moduleId: string): void {
  for (const key of keysByModule.get(moduleId) ?? []) {
    delete appRegistry[key];
  }
  keysByModule.delete(moduleId);
}

// How many components a module has registered (0 until its bundle is loaded).
export const moduleComponentCount = (moduleId: string): number => keysByModule.get(moduleId)?.length ?? 0;

// Registers a module's components as `<moduleId>:<entry.name>`; replaces any previous set of that module.
export function registerModuleEntries(moduleId: string, entries: ComponentRegistryEntry[]): void {
  unregisterModuleEntries(moduleId);
  // `app-core-cli package` bundles a lib with NODE_ENV=production, which turns the known keys of its generated entries into `[]`: the renderer of
  // the development shell would call every key of the component unknown. Without the field it says once per type that the keys are not checked.
  const prefixed = createRegistry(
    entries.map(({ knownKeys, ...entry }) => ({ ...entry, ...(knownKeys !== undefined && knownKeys.length === 0 ? {} : { knownKeys }), name: `${moduleId}:${entry.name}` })),
  );
  Object.assign(appRegistry, prefixed);
  keysByModule.set(moduleId, Object.keys(prefixed));
}
