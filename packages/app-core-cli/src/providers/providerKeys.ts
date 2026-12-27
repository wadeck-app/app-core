import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DslKeysManifest } from '@wadeck-app/dsl-renderer/build/unknownKeys';
import { getErrorMessage } from '@wadeck-app/app-core-server/errors';
import { OUTPUT_DIR } from '#common/outputDir.js';
import { locateProvider, type Links } from './providers.js';

// Where `package` writes the known keys of the components a module brings (see package.ts, buildDslLib).
const PROVIDER_KEYS_FILE = `${OUTPUT_DIR}/dsl-lib/known-keys.json`;

export type ProviderKeysResult = { ok: true; keys: DslKeysManifest } | { ok: false; why: string };

// The known keys of the components of module `providerId`, as its packaged build holds them, named "<providerId>:<Name>" (a file that already
// writes the prefix is kept as is). `why` says exactly what is missing: the provider, its build, or a readable file.
export function loadProviderKeys(moduleDir: string, providerId: string, links: Links): ProviderKeysResult {
  const location = locateProvider(moduleDir, providerId, links);
  if (!location.found) {
    return { ok: false, why: `module "${providerId}" was not found: ${location.why}` };
  }
  const file = path.join(location.located.root, PROVIDER_KEYS_FILE);
  if (!fs.existsSync(file)) {
    return { ok: false, why: `${file} does not exist (the provider "${providerId}" has no components, or was built without their known keys: rebuild it with the current app-core-cli "package")` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return { ok: false, why: `${file} is not valid JSON (${getErrorMessage(err).split('\n')[0]}): rebuild the provider "${providerId}"` };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, why: `${file} must be an object with one entry per component: rebuild the provider "${providerId}"` };
  }
  const keys: Record<string, unknown> = {};
  for (const [name, entry] of Object.entries(parsed)) {
    keys[name.startsWith(`${providerId}:`) ? name : `${providerId}:${name}`] = entry;
  }
  return { ok: true, keys: keys as unknown as DslKeysManifest };
}

// What a view check needs to judge the "<module>:<Name>" types of the modules a module declares.
export interface DependencyKeys {
  // Names the view in the findings.
  view?: string;
  // The id of the module being checked: its own types are judged with its own keys, not a provider's.
  ownId: string;
  requires: string[];
  optionalRequires: string[];
  load: (providerId: string) => ProviderKeysResult;
}

// Memoised loader for one `check` run.
export function dependencyLoader(moduleDir: string, links: Links): (providerId: string) => ProviderKeysResult {
  const cache = new Map<string, ProviderKeysResult>();
  return (providerId) => {
    let found = cache.get(providerId);
    if (found === undefined) {
      found = loadProviderKeys(moduleDir, providerId, links);
      cache.set(providerId, found);
    }
    return found;
  };
}

// The "<module>:<Name>" types written anywhere in a view, by module id, in order of appearance.
export function typesByModule(doc: unknown): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (value === null || typeof value !== 'object') {
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === '$type' && typeof child === 'string' && child.includes(':')) {
        const id = child.slice(0, child.indexOf(':'));
        const list = found.get(id) ?? [];
        if (!list.includes(child)) {
          list.push(child);
        }
        found.set(id, list);
      } else {
        walk(child);
      }
    }
  };
  walk(doc);
  return found;
}
