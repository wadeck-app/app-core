import { defineScenarios, type ScenarioDefinition } from '@wadeck-app/app-core-sdk/scenarios';

// What the browser does with an address: `import()` of the entry file the server announced (`scenariosUrl`). Replaced in tests.
export type ScenarioImporter = (url: string) => Promise<unknown>;

export const importScenarioEntry: ScenarioImporter = (url) => import(/* @vite-ignore */ url);

// The scenarios a module ships, from its entry file. Every failure names the module and the address, so it can be fixed from the message.
export async function loadScenarios(moduleId: string, url: string, importer: ScenarioImporter = importScenarioEntry): Promise<readonly ScenarioDefinition[]> {
  let loaded: unknown;
  try {
    loaded = await importer(url);
  } catch (err) {
    throw new Error(`The scenarios of module "${moduleId}" could not be loaded from ${url}: ${err instanceof Error ? err.message : String(err)}. Package the module again (app-core-cli package) and register it.`);
  }
  const list: unknown = typeof loaded === 'object' && loaded !== null ? Reflect.get(loaded, 'default') : undefined;
  if (!Array.isArray(list)) {
    throw new Error(`The scenarios entry of module "${moduleId}" (${url}) must default-export the list returned by defineScenarios([...]) of @wadeck-app/app-core-sdk/scenarios; it exports ${list === undefined ? 'no default' : typeof list}.`);
  }
  try {
    return defineScenarios(list as ScenarioDefinition[]);
  } catch (err) {
    throw new Error(`The scenarios of module "${moduleId}" are not valid: ${err instanceof Error ? err.message : String(err)}`);
  }
}
