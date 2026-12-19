import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DslKeysManifest } from '@wadeck-app/dsl-renderer/build/unknownKeys';
import { installedPackage } from './libKnownKeys.js';

// The known keys of the components written in the module itself (`src/dsl-components`) are computed, never committed by hand: `check` judges the views
// against them and `package` ships them next to the entries of the lib. They are computed with `generateKnownKeysManifest` of the dsl-renderer INSTALLED IN
// THE MODULE (the version its components were written for, like the layer rules), so a missing or stale file cannot exist.
const RENDERER = '@wadeck-app/dsl-renderer';
const GENERATOR = path.join('dist', 'build', 'entriesGenerator.js');
export const MODULE_KNOWN_KEYS = 'src/dsl-components/known-keys.json';

export type OwnKeysResult = { ok: true; manifest: DslKeysManifest } | { ok: false; problem: string; fix: string };

const TAG_FIX =
  'Put the JSDoc tag `@registryCategory atomic|composite|disposition` on each exported component function of src/dsl-components and describe its props in a `<Name>Props` interface; the generator reads both.';

export async function generateOwnKeys(moduleDir: string): Promise<OwnKeysResult> {
  const root = installedPackage(moduleDir, RENDERER);
  if (root === undefined) {
    return {
      ok: false,
      problem: `${RENDERER} is not installed (looked from ${moduleDir}), so the known keys of src/dsl-components cannot be computed and the component types and keys of the views would go unchecked`,
      fix: `Install it in the module ("npm install ${RENDERER}@latest"), at the version the components were written for.`,
    };
  }
  const entry = path.join(root, GENERATOR);
  if (!fs.existsSync(entry)) {
    return {
      ok: false,
      problem: `the ${RENDERER} installed in the module (${root}) has no ${GENERATOR.replace(/\\/g, '/')}, so the known keys of src/dsl-components cannot be computed`,
      fix: `Update it ("npm install ${RENDERER}@latest").`,
    };
  }
  try {
    const loaded = (await import(pathToFileURL(entry).href)) as { generateKnownKeysManifest?: (dirs: string[]) => DslKeysManifest };
    if (typeof loaded.generateKnownKeysManifest !== 'function') {
      return { ok: false, problem: `${entry} exports no generateKnownKeysManifest, so the known keys of src/dsl-components cannot be computed`, fix: `Update ${RENDERER} ("npm install ${RENDERER}@latest").` };
    }
    return { ok: true, manifest: loaded.generateKnownKeysManifest([path.join(moduleDir, 'src', 'dsl-components')]) };
  } catch (err) {
    return { ok: false, problem: `the known keys of src/dsl-components cannot be computed: ${(err as Error).message.split('\n')[0]}`, fix: TAG_FIX };
  }
}

// Same JSON whatever the order of the keys.
function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// What is wrong with a `src/dsl-components/known-keys.json` committed by hand: not JSON, or different from what the components give today. Undefined when there is
// none or it is the same.
export function committedKeysProblem(moduleDir: string, computed: DslKeysManifest): { problem: string; fix: string } | undefined {
  const file = path.join(moduleDir, MODULE_KNOWN_KEYS);
  if (!fs.existsSync(file)) {
    return undefined;
  }
  const fix = `Delete ${MODULE_KNOWN_KEYS}: \`check\` and \`package\` compute the known keys from the components, so a committed copy can only be stale. (To keep a copy for another tool, regenerate it with generateKnownKeysManifest of ${RENDERER}.)`;
  let committed: unknown;
  try {
    committed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return { problem: `${MODULE_KNOWN_KEYS} is not valid JSON (${(err as Error).message.split('\n')[0]})`, fix };
  }
  if (canonical(committed) !== canonical(computed)) {
    return { problem: `${MODULE_KNOWN_KEYS} is out of date: it differs from the known keys of the components in src/dsl-components`, fix };
  }
  return undefined;
}
