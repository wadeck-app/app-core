import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DslKeysManifest } from '@wadeck-app/dsl-renderer/build/unknownKeys';

// The known keys of the components a module brings (its dsl-lib): the same shape as dsl-ui's known-keys.json (`generateKnownKeysManifest` of
// @wadeck-app/dsl-renderer). `check` judges the views against it like the ones of dsl-ui; `package` writes it next to the entries of the lib. The ones of the
// components written in the module itself are computed (see ownKeys.ts); a lib kept in its own package commits its own at `src/generated/known-keys.json` of
// that package (its generate-entries script writes it), and those are read here.
const PACKAGE_KNOWN_KEYS = 'src/generated/known-keys.json';
export const LIB_KNOWN_KEYS_OUTPUT = 'known-keys.json';

// dsl-ui is the base manifest of `check`; its file is not a lib's.
const BASE_PACKAGES: ReadonlySet<string> = new Set(['@wadeck-app/dsl-ui', '@wadeck-app/dsl-renderer']);

const IMPORT = /(?:from|import)\s*['"]([^'"]+)['"]/g;

function sourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx|mts|js|jsx|mjs)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

// The package behind an import: "@scope/name/sub" -> "@scope/name", "name/sub" -> "name"; undefined for a relative or absolute path, a node: builtin or a "#" import (package.json "imports", a path of the module).
function packageOf(specifier: string): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || specifier.startsWith('#')) {
    return undefined;
  }
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

// Folder of an installed package as the module sees it (a workspace link is followed to the real folder), or undefined.
export function installedPackage(moduleDir: string, name: string): string | undefined {
  for (let dir = path.resolve(moduleDir); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', ...name.split('/'));
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return fs.realpathSync(candidate);
    }
    if (path.dirname(dir) === dir) {
      return undefined;
    }
  }
}

// The folder of each package (a workspace link followed to its real folder) that `src/dsl-components` imports, dsl-ui and dsl-renderer left out:
// the libs a module's components come from when they are kept in their own package (like dsl-lib-machine).
export function findLibPackageRoots(moduleDir: string): string[] {
  const names = new Set<string>();
  for (const file of sourceFiles(path.join(moduleDir, 'src', 'dsl-components'))) {
    for (const match of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const name = packageOf(match[1] ?? '');
      if (name !== undefined && !BASE_PACKAGES.has(name)) {
        names.add(name);
      }
    }
  }
  return [...names]
    .sort()
    .map((name) => installedPackage(moduleDir, name))
    .filter((folder): folder is string => folder !== undefined);
}

// The packages among those that are a component lib: the ones that commit the known keys their generate-entries script writes. The rules about the components
// judge these and not a library the components merely import (an engine, a client).
export function findComponentLibRoots(moduleDir: string): string[] {
  return findLibPackageRoots(moduleDir).filter((folder) => fs.existsSync(path.join(folder, PACKAGE_KNOWN_KEYS)));
}

// The `src/generated/known-keys.json` of each package that `src/dsl-components` imports (a lib kept in its own package, like dsl-lib-machine). Absolute
// paths of the files that exist.
export function findLibKnownKeys(moduleDir: string): string[] {
  const files: string[] = [];
  for (const folder of findLibPackageRoots(moduleDir)) {
    files.push(path.join(folder, PACKAGE_KNOWN_KEYS));
  }
  return [...new Set(files)].filter((file) => fs.existsSync(file));
}

export interface OwnKeys {
  // The components of the lib, named as the views write them: "<moduleId>:<Name>".
  manifest: DslKeysManifest;
  files: string[];
}

function parseKeysFile(file: string): DslKeysManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${(err as Error).message.split('\n')[0]}): regenerate it with the generate-entries script of the lib`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${file} must be an object with one entry per component: regenerate it with the generate-entries script of the lib`);
  }
  return parsed as DslKeysManifest;
}

// The known keys of the module's own components (`generated`, computed from src/dsl-components) and of the lib packages it imports, prefixed with its id;
// undefined when there are none. A package file that cannot be read throws with the file and the way out (never taken for "no file").
export function loadOwnKeys(moduleDir: string, moduleId: string, generated: DslKeysManifest = {}): OwnKeys | undefined {
  const files = findLibKnownKeys(moduleDir);
  if (files.length === 0 && Object.keys(generated).length === 0) {
    return undefined;
  }
  const manifest: Record<string, unknown> = {};
  for (const [name, entry] of Object.entries(generated)) {
    manifest[`${moduleId}:${name}`] = entry;
  }
  for (const file of files) {
    for (const [name, entry] of Object.entries(parseKeysFile(file))) {
      manifest[`${moduleId}:${name}`] = entry;
    }
  }
  return { manifest: manifest as unknown as DslKeysManifest, files };
}

// Where `package` puts the merged file, and what it writes: the names stay as the lib generated them (the prefix is the module's, added by readers).
export function mergedLibKnownKeys(moduleDir: string, generated: DslKeysManifest = {}): { json: string; files: string[] } | undefined {
  const files = findLibKnownKeys(moduleDir);
  if (files.length === 0 && Object.keys(generated).length === 0) {
    return undefined;
  }
  const merged: Record<string, unknown> = { ...generated };
  for (const file of files) {
    Object.assign(merged, parseKeysFile(file));
  }
  return { json: `${JSON.stringify(merged, null, 2)}\n`, files };
}
