import { createRegistry, type ComponentRegistryEntry } from '@wadeck-app/dsl-renderer';
import { allEntries } from './generated/entries.js';
import { NestedPageEntry } from './NestedPage.js';

// Real dsl-ui component catalogue, auto-generated at build time by
// @wadeck-app/dsl-renderer's entriesGenerator (see vite.config.ts). Modules add
// their own components at runtime (dsl-lib) under a `<moduleId>:` prefix.
// A hot update of the dev server evaluates this file again: a registry created anew would be empty while the module libs, whose status lives in React
// state, still say "ready" (every page then says "has no component"). The registry and its key map are kept on globalThis; only the built-in
// entries are refreshed.
const holder = globalThis as unknown as { __appCoreRegistry?: { registry: ReturnType<typeof createRegistry>; keys: Map<string, string[]> } };
holder.__appCoreRegistry ??= { registry: {}, keys: new Map() };
export const appRegistry = holder.__appCoreRegistry.registry;
Object.assign(appRegistry, createRegistry([...allEntries, NestedPageEntry]));

const keysByModule = holder.__appCoreRegistry.keys;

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
